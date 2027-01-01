//! Per-vehicle component wear, statutory inspection (gameplay model), and stock-backed work.
use super::{dates, depot, model::{BookingKind, Cents, Company, Vehicle}, parts::{self, Part}, rng::Rng};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Component { Engine, Gearbox, Brakes, Tyres, Suspension, Battery, Cooling }

impl Component {
    pub const ALL: [Self; 7] = [Self::Engine, Self::Gearbox, Self::Brakes, Self::Tyres, Self::Suspension, Self::Battery, Self::Cooling];
    pub fn label(self) -> &'static str { match self {
        Self::Engine=>"Engine", Self::Gearbox=>"Gearbox", Self::Brakes=>"Brakes", Self::Tyres=>"Tyres", Self::Suspension=>"Suspension", Self::Battery=>"Battery", Self::Cooling=>"Cooling system"
    }}
    pub fn part(self) -> Part { match self {
        Self::Engine=>Part::Engine, Self::Gearbox=>Part::Gearbox, Self::Brakes=>Part::BrakePads, Self::Tyres=>Part::TyreSet, Self::Suspension=>Part::Suspension, Self::Battery=>Part::Battery, Self::Cooling=>Part::CoolingSystem
    }}
    fn lifetime(self) -> f64 { match self { Self::Engine=>550_000., Self::Gearbox=>420_000., Self::Brakes=>85_000., Self::Tyres=>105_000., Self::Suspension=>180_000., Self::Battery=>150_000., Self::Cooling=>220_000. } }
    fn index(self) -> usize { self as usize }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Specialist {
    pub employee:u32,
    pub component:Component,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Entry {
    pub date: String,
    pub km: f64,
    pub action: String,
    pub component: Option<Component>,
    pub cost: Cents,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct State {
    pub health: [f64; 7],
    pub next_inspection: String,
    #[serde(default)]
    pub history: Vec<Entry>,
}

impl State {
    pub fn initial(v: &Vehicle, today: &str) -> Self {
        let mut rng=Rng::of(&[&v.bus, &v.number, "component-wear"], v.id as i64);
        let mut health=[100.; 7];
        for part in Component::ALL {
            // Existing saves keep their overall condition; no sudden critical failure during migration.
            health[part.index()]=(v.condition + rng.range(-8.,12.)).clamp(25.,100.);
        }
        Self { health, next_inspection: dates::add(today,if v.acquired==today {365}else{300+(v.id%66) as i64}), history: Vec::new() }
    }
    pub fn health(&self, part: Component) -> f64 { self.health[part.index()].clamp(0.,100.) }
    pub fn weakest(&self) -> Component {
        Component::ALL.into_iter().min_by(|a,b| self.health(*a).total_cmp(&self.health(*b))).unwrap_or(Component::Engine)
    }
    pub fn safety(&self) -> f64 {
        [Component::Brakes,Component::Tyres,Component::Suspension].into_iter().map(|p| self.health(p)).fold(100.,f64::min)
    }
    fn record(&mut self, date: &str, km: f64, action: &str, component: Option<Component>, cost: Cents) {
        self.history.push(Entry { date: date.into(), km, action: action.into(), component, cost });
        if self.history.len()>120 { self.history.drain(..self.history.len()-120); }
    }
}

pub fn state(v: &Vehicle, today: &str) -> State { v.maintenance.clone().unwrap_or_else(||State::initial(v,today)) }
pub fn init(v: &mut Vehicle, today: &str) {
    if v.maintenance.is_none() { v.maintenance=Some(State::initial(v,today)); }
}
pub fn blocked(v: &Vehicle, date: &str) -> bool {
    v.maintenance.as_ref().is_some_and(|s| s.safety()<15.0 || s.health(Component::Engine)<10.0 || s.health(Component::Gearbox)<10.0 || dates::between(date,&s.next_inspection)<0)
}
pub fn overdue(v: &Vehicle, date: &str) -> bool {
    v.maintenance.as_ref().is_some_and(|s|dates::between(date,&s.next_inspection)<0)
}
pub fn risk_factor(v: &Vehicle) -> f64 {
    v.maintenance.as_ref().map(|s|1.0+2.5*((70.0-s.health(s.weakest())).max(0.0)/70.0).powi(2)).unwrap_or(1.0)
}
pub fn wear(v: &mut Vehicle, date: &str, km: f64) {
    init(v,date);
    let Some(s)=v.maintenance.as_mut() else { return };
    let km=km.max(0.);
    let age=dates::years_between(&v.built,date).max(0.);
    for part in Component::ALL {
        let daily= match part { Component::Battery=>0.025, Component::Cooling|Component::Suspension=>0.006, _=>0. };
        let delta=km/part.lifetime()*100.0*(1.0+(age/30.0).min(1.0)) + daily;
        s.health[part.index()]=(s.health(part)-delta).max(0.);
    }
}
pub fn fault(v: &mut Vehicle, date: &str, accident: bool) {
    init(v,date);
    let km=v.km;
    let s=v.maintenance.as_mut().unwrap();
    let part=if accident { Component::Suspension } else { s.weakest() };
    s.health[part.index()]=(s.health(part)-if accident { 18. } else { 12. }).max(0.);
    s.record(date,km,if accident {"Accident"} else {"Breakdown"},Some(part),0);
}
/// Record the recovery itself separately from the mechanical repair.
pub fn recovered(v: &mut Vehicle,date:&str,cost:Cents) {
    init(v,date);
    v.maintenance.as_mut().unwrap().record(date,v.km,"Roadside recovery",None,cost);
}
pub fn fitted(v: &mut Vehicle, date: &str, part: Part) {
    let Some(component)=Component::ALL.into_iter().find(|p| p.part()==part) else {return};
    init(v,date);
    let s=v.maintenance.as_mut().unwrap();
    s.health[component.index()]=100.;
    s.record(date,v.km,"Component replaced",Some(component),0);
}
pub fn workshop(v: &mut Vehicle, date: &str, kind: depot::JobKind, cost: Cents) {
    init(v,date);
    let s=v.maintenance.as_mut().unwrap();
    match kind {
        depot::JobKind::Overhaul => { for p in &mut s.health { *p=(*p).max(96.); } }
        depot::JobKind::Repair => { let p=s.weakest(); s.health[p.index()]=s.health(p).max(78.); }
        _=>{}
    }
    s.record(date,v.km,kind.label(),None,cost);
}

fn available(c: &Company, id:u32) -> Result<&Vehicle,&'static str> {
    let v=c.vehicle(id).ok_or("This bus is not in the fleet.")?;
    if v.fire_damage.is_some() || !v.held_on(&c.date) { return Err("A burnt bus cannot return to service."); }
    if v.in_workshop(&c.date) || c.site.job_of(id).is_some() {return Err("The workshop has a job for this bus already.");}
    if c.clock.today.as_ref().filter(|s|s.date==c.date).is_some_and(|s| {
        let now=c.clock.minute as i32;
        super::control::busy(s).iter().any(|&(bus,a,b)|bus==id && a<=now && now<b)
    }) { return Err("The bus is on duty now."); }
    if c.site.bays()>0 && depot::bays_used(c,&c.date)>=c.site.bays() {return Err("No free workshop bay.");}
    Ok(v)
}
pub fn inspection_cost(c:&Company)->Cents {
    (if c.site.has(depot::Upgrade::InspectionLane) { 95_00. } else { 175_00. }*c.price_index).round() as Cents
}
pub fn replacement_cost(c:&Company, part:Component)->Cents {
    let hourly=if parts::mechanics(c,&c.date).count()>0 { 42_00. } else { 86_00. };
    (part.part().hours()*hourly*c.price_index*specialist_factor(c,part.part(),&c.date)).round() as Cents
}
pub fn inspect(c:&mut Company,id:u32)->Result<bool,&'static str> {
    let v=available(c,id)?;
    let passed=state(v,&c.date).safety()>=35. && state(v,&c.date).health(Component::Engine)>=20. && state(v,&c.date).health(Component::Gearbox)>=20.;
    let cost=inspection_cost(c);
    if !c.can_pay(cost) {return Err("Not enough cash.");}
    let date=c.date.clone();
    let v=c.fleet.iter_mut().find(|v|v.id==id).unwrap();
    init(v,&date);
    let s=v.maintenance.as_mut().unwrap();
    s.next_inspection=dates::add(&date,if passed {365} else {-1});
    s.record(&date,v.km,if passed {"Inspection passed"} else {"Inspection failed"},None,cost);
    v.workshop_until=Some(date.clone());
    let text=format!("{} {}",if passed {"Inspection passed"} else {"Inspection failed"},v.number);
    c.book(BookingKind::Maintenance,-cost,text,false);
    Ok(passed)
}
pub fn replace(c:&mut Company,id:u32,part:Component)->Result<(),&'static str> {
    available(c,id)?;
    if c.stores.count(part.part())==0 {return Err("No spare part in stock.");}
    let cost=replacement_cost(c,part);
    if !c.can_pay(cost) {return Err("Not enough cash.");}
    let date=c.date.clone();
    c.stores.take(part.part());
    let v=c.fleet.iter_mut().find(|v|v.id==id).unwrap();
    init(v,&date);
    let s=v.maintenance.as_mut().unwrap();
    let improvement=(100.-s.health(part))/7.;
    s.health[part.index()]=100.;
    s.record(&date,v.km,"Component replaced",Some(part),cost);
    v.condition=(v.condition+improvement).min(100.);
    v.workshop_until=Some(dates::add(&date,if part.part().hours()>8. {1} else {0}));
    let text=format!("{} - {}",v.number,part.label());
    c.book(BookingKind::Repair,-cost,text,false);
    Ok(())
}

pub fn specialist_factor(c:&Company,part:Part,date:&str)->f64 {
    let specialised=parts::mechanics(c,date).any(|e|c.site.specialists.iter().any(|a|a.employee==e.id && a.component.part()==part));
    if specialised {0.8}else{1.0}
}
pub fn specialize(c:&mut Company,employee:u32,component:Option<Component>)->Result<(),&'static str>{
    if !c.staff.iter().any(|e|e.id==employee && e.role==super::model::Role::Mechanic && e.employed_on(&c.date)) {return Err("This employee is not a mechanic.");}
    c.site.specialists.retain(|a|a.employee!=employee);
    if let Some(component)=component {c.site.specialists.push(Specialist{employee,component});}
    Ok(())
}
/// Casual companies continue to manage statutory checks themselves, at real workshop capacity.
pub fn auto(c:&mut Company) {
    if !c.game_mode.casual() {return;}
    let date=c.date.clone();
    let ids:Vec<_>=c.fleet.iter().filter(|v|v.fire_damage.is_none() && v.maintenance.as_ref().is_some_and(|s|dates::between(&date,&s.next_inspection)<=10 || s.safety()<35. || s.health(Component::Engine)<20. || s.health(Component::Gearbox)<20.)).map(|v|v.id).collect();
    for id in ids.into_iter().take(6) {
        let Some(v)=c.vehicle(id) else {continue};
        let s=state(v,&date);
        let p=s.weakest();
        if s.health(p)<35. {let _=replace(c,id,p);}
        else if dates::between(&date,&s.next_inspection)<=10 {let _=inspect(c,id);}
    }
}
