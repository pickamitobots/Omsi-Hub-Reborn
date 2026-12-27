//! Official openOMSI selects AI vehicles through a timetable tour's depot group.
//! Give each assigned company vehicle a single-entry group and generate AI-only
//! tours in a per-drive Chrono zip. Original timetable and AI lists are never
//! modified: openOMSI scans Chrono scenarios across all mounted content roots.

use hub_game::bridge::{Fleet, FleetTrip};
use hub_omsi::map::Calendar;
use hub_omsi::text::CfgFile;
use hub_omsi::timetable::{self, DayMask, Line, Tour, TourTrip};
use hub_omsi::vfs::{same_name, Vfs};
use std::collections::{BTreeMap, HashMap};
use std::io::Write;
use std::path::{Path, PathBuf};

const AI_FILE: &str = "ailists_#user.cfg";

fn safe_rel(s: &str) -> bool {
    !s.is_empty() && !s.starts_with(['/', '\\']) && !s.contains([':', '\0', '\r', '\n', '\t'])
        && s.split(['/', '\\']).all(|p| !p.is_empty() && p != "." && p != "..")
}

fn clean(s: &str) -> bool {
    !s.contains(['\r', '\n', '\t', '\0']) && !s.starts_with('[')
}

fn match_name(a: &str, b: &str) -> bool { same_name(a.trim(), b.trim()) }

struct Generated {
    fleet: Fleet,
    files: Vec<(String, String)>,
    groups: String,
    warnings: Vec<String>,
    deactivated: Vec<String>,
    player_lines: usize,
}

/// A separate synthetic line per original line, and a synthetic tour per assigned
/// vehicle on that original tour. Only actual, scheduled trips are cloned. The
/// original line/tour remains available to the player. Trip references retain
/// the original routes, stops, times and profiles, including custom/Chrono lines.
fn generate(vfs: &Vfs, fleet: &Fleet, hof: &str, issued: u64, player_tours: &[(String, String)]) -> Result<Generated, String> {
    let map = fleet.map.replace('\\', "/");
    if !safe_rel(&map) || !map.to_ascii_lowercase().starts_with("maps/") || !map.to_ascii_lowercase().ends_with("/global.cfg") || !clean(hof) {
        return Err("Invalid map or depot name for the company fleet".into());
    }
    let dir = map.rsplit_once('/').unwrap().0;
    let date = chrono::NaiveDate::parse_from_str(&fleet.date, "%Y-%m-%d").map_err(|e| e.to_string())?;
    let tt = timetable::timetable_for(vfs, &map, date).map_err(|e| e.to_string())?.ok_or("The map has no timetable")?;
    let cal = vfs.resolve(&format!("{dir}/Holidays.txt")).and_then(|p| CfgFile::read(p).ok()).map(|f| Calendar::parse(&f)).unwrap_or_default();
    let mut out = fleet.clone();
    out.exact = true;
    let mut groups = BTreeMap::<u32, FleetTrip>::new();
    let mut rows = BTreeMap::<(usize, usize, u32), Vec<(usize, usize, TourTrip)>>::new();
    let mut missing = Vec::new();
    let mut warnings = Vec::new();
    for (i, row) in fleet.trips.iter().enumerate() {
        let Some(id) = row.vehicle_id else { missing.push(format!("{}/{}: no vehicle assigned", row.line, row.tour)); continue };
        if !safe_rel(&row.bus) || !row.bus.to_lowercase().starts_with("vehicles/") && !row.bus.to_lowercase().starts_with("vehicles\\")
            || ![&row.paint, &row.number, &row.plate].into_iter().all(|s| clean(s)) || row.number.trim().is_empty() {
            missing.push(format!("{}/{}: invalid vehicle identity", row.line, row.tour)); continue;
        }
        if !groups.contains_key(&id) && vfs.resolve(&row.bus).is_none_or(|p| !p.is_file()) {
            missing.push(format!("{}: bus file not installed ({})", row.number, row.bus)); continue;
        }
        if groups.get(&id).is_some_and(|p| p.bus != row.bus || p.paint != row.paint || p.number != row.number || p.plate != row.plate) {
            missing.push(format!("Vehicle {id} has inconsistent identities")); continue;
        }
        let Some(sec) = row.departure.filter(|s| s.is_finite()) else { missing.push(format!("{}/{}: no departure", row.line, row.tour)); continue };
        let mut found = Vec::new();
        for (li, l) in tt.lines.iter().enumerate().filter(|(_, l)| match_name(&l.name, &row.line)) {
            for (ti, t) in l.tours.iter().enumerate().filter(|(_, t)| match_name(&t.number, &row.tour) && t.days.runs_on(&cal, date)) {
                for (j, trip) in t.trips.iter().enumerate().filter(|(_, t)| (t.departure as f64 * 60.0 - sec).abs() < 1.0) {
                    found.push((li, ti, j, trip.clone()));
                }
            }
        }
        if found.len() != 1 {
            missing.push(format!("{}/{} at {sec:.0}: timetable match count {}", row.line, row.tour, found.len())); continue;
        }
        let (li, ti, j, trip) = found.pop().unwrap();
        // A broken reference in the map cannot be driven by either engine. Do
        // not substitute a different route, but don't block the rest of the fleet.
        if !tt.trips.iter().any(|t| match_name(&t.name, &trip.trip)) {
            warnings.push(format!("{}/{} at {sec:.0}: missing map trip {}", row.line, row.tour, trip.trip));
            continue;
        }
        groups.entry(id).or_insert_with(|| row.clone());
        rows.entry((li, ti, id)).or_default().push((i, j, trip));
    }
    if !missing.is_empty() {
        return Err(format!("Cannot assign the exact company fleet ({} trips): {}", missing.len(), missing.iter().take(6).cloned().collect::<Vec<_>>().join("; ")));
    }

    // Unique per-session names, one group per vehicle (one model, registration,
    // number, repaint and depot). No lottery with the map's original AI groups.
    let group = |id: u32| format!("RB_{issued}_{id}");
    let mut text = String::new();
    for (id, v) in &groups {
        use std::fmt::Write as _;
        let bus = v.bus.replace('/', "\\");
        let _ = write!(text, "\r\n[aigroup_depot]\r\n{}\r\n{}\r\n[aigroup_depot_typgroup_2]\r\n{}\r\n{}\t{}\t{}\r\n[end]\r\n", group(*id), hof, bus, v.number, v.plate, v.paint);
    }
    let mut lines = BTreeMap::<usize, Line>::new();
    for ((li, _ti, id), mut entries) in rows {
        entries.sort_by_key(|(_, j, _)| *j);
        let l = lines.entry(li).or_insert_with(|| Line { name: format!("rb_ai_{issued}_{li}"), priority: tt.lines[li].priority, user_allowed: false, ..Default::default() });
        // One tour for a contiguous sequence of assigned trips. Gaps (including
        // cancelled/other-vehicle journeys) must not be filled by the same AI bus.
        let mut prev = None;
        for (i, j, trip) in entries {
            if prev.is_none_or(|p| p + 1 != j) {
                l.tours.push(Tour { number: format!("rb{issued}_{li}_{}", l.tours.len() + 1), ai_group: group(id), days: DayMask::ALWAYS, trips: vec![] });
            }
            let t = l.tours.last_mut().unwrap();
            t.trips.push(trip);
            let row = &mut out.trips[i];
            row.ai_line = l.name.clone();
            row.ai_tour = t.number.clone();
            row.ai_trip = Some(t.trips.len() as u32);
            row.source_trip = Some((j + 1) as u32);
            prev = Some(j);
        }
    }
    // The Chrono deactivation list suppresses ALL original timetable lines,
    // including the map's custom lines, before the stock scheduler starts.
    // Reinstate only the tours the player actually needs, with their original
    // trip numbers/days/profiles and a deliberately nonexistent AI group.
    // openOMSI's scheduler cannot draw a vehicle from that group; the player
    // explicitly launches their assigned bus, so their duty still works.
    let prefix = format!("{dir}/Chrono/zz_Reborn_{issued}/TTData");
    let mut files: Vec<_> = lines.into_values().map(|l| (format!("{prefix}/{}.ttl", l.name), l.to_text())).collect();
    let mut deactivated = Vec::new();
    let mut player_lines = 0;
    for line in &tt.lines {
        if !safe_rel(&line.name) || line.name.contains(['/', '\\']) || !clean(&line.name) {
            return Err(format!("Cannot isolate unsafe timetable name {}", line.name));
        }
        deactivated.push(line.name.clone());
        let mut player = line.clone();
        player.tours.retain(|t| player_tours.iter().any(|(l, n)| match_name(l, &line.name) && match_name(n, &t.number)));
        if player.tours.is_empty() { continue; }
        for t in &mut player.tours { t.ai_group = format!("RB_PLAYER_ONLY_{issued}"); }
        files.push((format!("{prefix}/{}.ttl", player.name), player.to_text()));
        player_lines += 1;
    }
    for (line, tour) in player_tours {
        if !tt.lines.iter().any(|l| match_name(&l.name, line) && l.tours.iter().any(|t| match_name(&t.number, tour))) {
            return Err(format!("Cannot preserve the player's duty {line}/{tour}: timetable tour not found"));
        }
    }
    Ok(Generated { fleet: out, files, groups: text, warnings, deactivated, player_lines })
}

/// Carry the session's immutable route bindings through live delay updates. A
/// different vehicle/repaint on a trip cannot be faked with the old group.
pub(crate) fn keep_bindings(next: &mut Fleet, previous: &Fleet) {
    if !previous.exact { return }
    next.exact = true;
    let key = |t: &FleetTrip| (t.line.to_lowercase(), t.tour.to_lowercase(), t.departure.map(|d| d.round() as i64), t.vehicle_id);
    let old: HashMap<_, _> = previous.trips.iter().map(|t| (key(t), t)).collect();
    for t in &mut next.trips {
        if let Some(p) = old.get(&key(t)).filter(|p| p.bus == t.bus && p.paint == t.paint && p.number == t.number && p.plate == t.plate) {
            t.ai_line = p.ai_line.clone(); t.ai_tour = p.ai_tour.clone(); t.ai_trip = p.ai_trip; t.source_trip = p.source_trip;
        }
    }
}

/// The archive lives outside the game's permanent content roots. It is mounted
/// only for the process launched by Reborn and contains a date-specific Chrono
/// scenario. A crash leaves at most this unused zip, never a changed map.
pub(crate) struct Overlay {
    archive: PathBuf,
}

impl Drop for Overlay {
    fn drop(&mut self) {
        if let Err(e) = std::fs::remove_file(&self.archive) {
            if e.kind() != std::io::ErrorKind::NotFound {
                hub_core::log_line(&format!("reborn fleet: temporary archive cleanup: {e}"));
            }
        }
    }
}

pub(crate) fn prepare(data: &Path, vfs: &Vfs, fleet: &Fleet, hof: &str, issued: u64, player_tours: &[(String, String)]) -> Result<(Overlay, Fleet, PathBuf, Vec<String>), String> {
    let generated = generate(vfs, fleet, hof, issued, player_tours)?;
    let map = fleet.map.replace('\\', "/");
    let dir = map.rsplit_once('/').unwrap().0;
    let scenario = format!("{dir}/Chrono/zz_Reborn_{issued}");
    let date = fleet.date.replace('-', "");
    let archive = data.join(format!("reborn-fleet-session-{issued}.zip"));
    let guard = Overlay { archive: archive.clone() };
    let mut zip = zip::ZipWriter::new(std::fs::File::create(&archive).map_err(|e| e.to_string())?);
    let mut entry = |path: &str, body: &str| -> Result<(), String> {
        zip.start_file(path, zip::write::SimpleFileOptions::default()).map_err(|e| e.to_string())?;
        zip.write_all(body.as_bytes()).map_err(|e| e.to_string())
    };
    let chrono = format!("[startdate]\r\n{date}\r\n[enddate]\r\n{date}\r\n[deactivate_lines]\r\n{}\r\n{}\r\n", generated.deactivated.len(), generated.deactivated.join("\r\n"));
    entry(&format!("{scenario}/Chrono.cfg"), &chrono)?;
    entry(&format!("{scenario}/{AI_FILE}"), &generated.groups)?;
    for (path, body) in &generated.files { entry(path, body)?; }
    zip.finish().map_err(|e| e.to_string())?;
    let count = generated.fleet.trips.iter().filter(|t| t.ai_trip.is_some()).count();
    hub_core::log_line(&format!("reborn fleet: {count} exact vehicle trips in {} AI timetable lines", generated.files.len() - generated.player_lines));
    hub_core::log_line(&format!("reborn fleet: {} stock lines disabled; {} player-only lines retained", generated.deactivated.len(), generated.player_lines));
    for warning in &generated.warnings { hub_core::log_line(&format!("reborn fleet: {warning}")); }
    Ok((guard, generated.fleet, archive, generated.warnings))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_vehicle_assignments_and_repaints_in_a_temporary_chrono() {
        let base = std::env::temp_dir().join(format!("reborn-fleet-test-{}", std::process::id()));
        let root = base.join("original");
        let data = base.join("data");
        let map = root.join("maps/TestMap");
        let tt = map.join("TTData");
        std::fs::create_dir_all(&tt).unwrap();
        std::fs::create_dir_all(&data).unwrap();
        std::fs::create_dir_all(root.join("Vehicles/A")).unwrap();
        std::fs::create_dir_all(root.join("Vehicles/B")).unwrap();
        for p in [map.join("global.cfg"), root.join("Vehicles/A/a.bus"), root.join("Vehicles/B/b.bus")] { std::fs::write(p, "").unwrap(); }
        std::fs::write(tt.join("route.ttp"), "[trip]\r\n\r\nTerminus\r\nX\r\n").unwrap();
        let player_tour = Tour { number: "5".into(), ai_group: "Stock".into(), days: DayMask::ALWAYS,
            trips: [600., 620., 640.].into_iter().map(|departure| TourTrip { trip: "route".into(), profile: 0, departure }).collect() };
        let other_tour = Tour { number: "6".into(), ..player_tour.clone() };
        let original = Line { name: "X".into(), user_allowed: true, tours: vec![player_tour, other_tour.clone()], ..Default::default() }.to_text();
        std::fs::write(tt.join("X.ttl"), &original).unwrap();
        let custom = Line { name: "oo_custom".into(), user_allowed: true, tours: vec![other_tour], ..Default::default() }.to_text();
        std::fs::write(tt.join("oo_custom.ttl"), &custom).unwrap();
        let a = FleetTrip { line: "X".into(), tour: "5".into(), departure: Some(36000.), vehicle_id: Some(1), bus: "Vehicles/A/a.bus".into(), number: "001".into(), plate: "XX-11-XX".into(), paint: "Azul".into(), ..Default::default() };
        let b = FleetTrip { departure: Some(37200.), vehicle_id: Some(2), bus: "Vehicles/B/b.bus".into(), number: "002".into(), plate: "YY-22-YY".into(), paint: "Verde".into(), ..a.clone() };
        let c = FleetTrip { departure: Some(38400.), ..a.clone() };
        let f = Fleet { company: "any-company".into(), map: "maps/TestMap/global.cfg".into(), date: "2027-08-17".into(), trips: vec![a,b,c], ..Default::default() };
        let vfs = Vfs::layered(vec![], root.clone());
        let (guard, exact, zip, warnings) = prepare(&data, &vfs, &f, "Test depot", 7, &[("X".into(), "5".into())]).unwrap();
        assert!(warnings.is_empty());
        assert!(exact.exact);
        assert!(exact.trips.iter().all(|t| t.ai_trip == Some(1)));
        assert_ne!(exact.trips[0].ai_tour, exact.trips[2].ai_tour);
        let mut archive = zip::ZipArchive::new(std::fs::File::open(&zip).unwrap()).unwrap();
        use std::io::Read;
        let mut groups = String::new();
        archive.by_name("maps/TestMap/Chrono/zz_Reborn_7/ailists_#user.cfg").unwrap().read_to_string(&mut groups).unwrap();
        assert!(groups.contains("001\tXX-11-XX\tAzul") && groups.contains("002\tYY-22-YY\tVerde"));
        let mut chrono = String::new();
        archive.by_name("maps/TestMap/Chrono/zz_Reborn_7/Chrono.cfg").unwrap().read_to_string(&mut chrono).unwrap();
        assert!(chrono.contains("[deactivate_lines]\r\n2\r\n") && chrono.contains("oo_custom") && chrono.contains("X\r\n"));
        let mut player = String::new();
        archive.by_name("maps/TestMap/Chrono/zz_Reborn_7/TTData/X.ttl").unwrap().read_to_string(&mut player).unwrap();
        assert_eq!(player.matches("[newtour]").count(), 1);
        assert!(player.contains("RB_PLAYER_ONLY_7") && player.contains("[userallowed]") && !player.contains("Stock"));
        assert!(archive.by_name("maps/TestMap/Chrono/zz_Reborn_7/TTData/oo_custom.ttl").is_err());
        #[cfg(feature = "native")]
        {
            let cfg = omsi_cfg::CfgFile::from_str("ailists.cfg", &groups);
            let ai = omsi_map::AiLists::parse(&cfg);
            assert_eq!(ai.groups.len(), 2);
            assert_eq!(ai.groups[0].typgroups[0].entries[0].paint, "Azul");
            assert_eq!(ai.groups[1].typgroups[0].entries[0].registration, "YY-22-YY");
        }
        drop(archive);
        assert_eq!(std::fs::read_to_string(tt.join("X.ttl")).unwrap(), original);
        assert_eq!(std::fs::read_to_string(tt.join("oo_custom.ttl")).unwrap(), custom);
        drop(guard);
        assert!(!zip.exists());
    }

    #[test]
    #[ignore = "Optional read-only validation using a real installed map and roster"]
    fn actual_map_fleet_read_only() {
        let file = std::env::var("REBORN_FLEET_TEST_FILE").unwrap();
        let content = PathBuf::from(std::env::var("REBORN_FLEET_TEST_CONTENT").unwrap());
        let root = PathBuf::from(std::env::var("REBORN_FLEET_TEST_ROOT").unwrap());
        let f: Fleet = serde_json::from_slice(&std::fs::read(file).unwrap()).unwrap();
        let vfs = Vfs::layered(vec![content], root);
        let player_tours: Vec<_> = std::env::var("REBORN_FLEET_TEST_PLAYER").ok().and_then(|s| s.split_once('/').map(|(l,t)| (l.to_owned(),t.to_owned()))).into_iter().collect();
        let g = generate(&vfs, &f, "Test depot", 42, &player_tours).unwrap();
        assert!(g.fleet.exact);
        assert_eq!(g.fleet.trips.len(), f.trips.len());
        assert!(g.fleet.trips.iter().filter(|t| t.ai_trip.is_some()).all(|t| t.source_trip.is_some()));
        assert_eq!(g.fleet.trips.iter().filter(|t| t.ai_trip.is_none()).count(), g.warnings.len());
        for warning in &g.warnings { println!("{warning}"); }
        println!("{} exact trips, {} lines, {} vehicle groups", g.fleet.trips.iter().filter(|t| t.ai_trip.is_some()).count(), g.files.len(), g.groups.matches("[aigroup_depot]").count());
        println!("{} original lines disabled; {} player-only lines retained", g.deactivated.len(), g.player_lines);
    }
}
