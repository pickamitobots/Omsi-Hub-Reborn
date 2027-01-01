//! Satellite yards: separate parking layouts on the company's home map. Repairs, stores and
//! staffing remain central. Each bus belongs to exactly one site; transfers happen off duty.
use super::{depot::Site, model::{BookingKind, Cents, Company}, yard};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Annex {
    pub id: u32,
    pub name: String,
    pub site: Site,
}

pub const MAX_ANNEXES: usize=5;
pub fn cost(c:&Company)->Cents {
    (95_000_00.0*c.price_index*super::econ_uk::mode(c.game_mode).costs).round() as Cents
}
pub fn site(c:&Company,id:u32)->Option<&Site> {
    if id==0 {Some(&c.site)} else {c.site.annexes.iter().find(|a|a.id==id).map(|a|&a.site)}
}
pub fn capacity(s:&Site, donors:usize)->usize {
    s.spaces().saturating_sub(yard::parts_bays(s).saturating_sub(donors))
}
pub fn allocated(c:&Company,id:u32,day:&str)->usize {
    c.fleet.iter().filter(|v|v.depot_id==id && v.held_on(day)).count()
}
pub fn sites(c:&Company)->impl Iterator<Item=(u32,&Site)> {
    std::iter::once((c.site.depot_id,&c.site)).chain(c.site.annexes.iter().map(|a|(a.id,&a.site)))
}
pub fn total_capacity(c:&Company)->usize {
    sites(c).map(|(id,s)|capacity(s,c.fleet.iter().filter(|v|v.depot_id==id && v.fire_damage.is_some()).count())).sum()
}
pub fn create(c:&mut Company,name:&str)->Result<u32,&'static str>{
    let name=name.trim();
    if name.is_empty() || name.chars().count()>40 {return Err("Enter a depot name (1 to 40 characters).");}
    if c.site.annexes.iter().any(|a|a.name.eq_ignore_ascii_case(name)) {return Err("A depot already has this name.");}
    if c.site.annexes.len()>=MAX_ANNEXES {return Err("The company has reached the depot limit.");}
    let price=cost(c);
    if !c.can_pay(price) {return Err("Not enough cash.");}
    let id=c.site.annexes.iter().map(|a|a.id).max().unwrap_or(0)+1;
    let mut site=Site::empty();
    site.depot_id=id;
    site.parking=1;
    yard::reconcile(&mut site);
    c.site.annexes.push(Annex{id,name:name.into(),site});
    c.book(BookingKind::Construction,-price,format!("Satellite depot: {name}"),false);
    Ok(id)
}
pub fn transfer_cost(c:&Company)->Cents {(65_00.0*c.price_index).round() as Cents}
pub fn transfer(c:&mut Company,id:u32,to:u32)->Result<(),&'static str> {
    let v=c.vehicle(id).ok_or("This bus is not in the fleet.")?;
    if v.depot_id==to {return Ok(());}
    if !v.held_on(&c.date) || v.in_workshop(&c.date) || c.site.job_of(id).is_some() {return Err("This bus is not at the depot.");}
    if c.clock.today.as_ref().filter(|s|s.date==c.date).is_some_and(|s| {let now=c.clock.minute as i32;super::control::busy(s).iter().any(|&(bus,a,b)|bus==id && a<=now && now<b)}) {return Err("A bus on duty cannot be moved.");}
    let target=site(c,to).ok_or("That depot does not exist.")?;
    let donors=c.fleet.iter().filter(|b|b.depot_id==to && b.fire_damage.is_some()).count()+usize::from(v.fire_damage.is_some());
    if allocated(c,to,&c.date)>=capacity(target,donors) {return Err("No free parking at this depot.");}
    let from=v.depot_id;
    let price=transfer_cost(c);
    if !c.can_pay(price) {return Err("Not enough cash.");}
    c.site.parking_assignments.retain(|p|p.vehicle!=id);
    for a in &mut c.site.annexes {a.site.parking_assignments.retain(|p|p.vehicle!=id);}
    let bus=c.fleet.iter_mut().find(|b|b.id==id).unwrap();
    bus.depot_id=to;
    let text=format!("Depot transfer: {} ({from} > {to})",bus.number);
    c.book(BookingKind::Maintenance,-price,text,false);
    Ok(())
}
/// New buses go to the primary yard unless it is physically full and an annex has room.
pub fn assign_new(c:&mut Company,id:u32) {
    if allocated(c,0,&c.date)<=capacity(&c.site,c.fleet.iter().filter(|v|v.depot_id==0 && v.fire_damage.is_some()).count()) {return;}
    let to=c.site.annexes.iter().find(|a|allocated(c,a.id,&c.date)<capacity(&a.site,c.fleet.iter().filter(|v|v.depot_id==a.id && v.fire_damage.is_some()).count())).map(|a|a.id);
    if let Some(to)=to { if let Some(v)=c.fleet.iter_mut().find(|v|v.id==id) {v.depot_id=to;} }
}
/// Use the existing validated yard operations for a particular site. The principal site is
/// restored even when an action is refused. No duplicated company, ledger or job state.
pub fn edit<T>(c:&mut Company,id:u32,f:impl FnOnce(&mut Company)->Result<T,&'static str>)->Result<T,&'static str> {
    if id==0 {return f(c);}
    let i=c.site.annexes.iter().position(|a|a.id==id).ok_or("That depot does not exist.")?;
    let annex=std::mem::replace(&mut c.site.annexes[i].site,Site::empty());
    let main=std::mem::replace(&mut c.site,annex);
    let result=f(c);
    let annex=std::mem::replace(&mut c.site,main);
    c.site.annexes[i].site=annex;
    result
}
pub fn migration(c:&mut Company){
    c.site.depot_id=0;
    for a in &mut c.site.annexes {a.site.depot_id=a.id; yard::reconcile(&mut a.site);}
    let valid:Vec<_>=c.site.annexes.iter().map(|a|a.id).collect();
    for v in &mut c.fleet { if v.depot_id!=0 && !valid.contains(&v.depot_id) {v.depot_id=0;} }
}
pub fn projection(c:&Company,id:u32)->Company {
    let mut shown=c.clone();
    if let Some(s)=site(c,id) {shown.site=s.clone();}
    let actual=shown.site.depot_id;
    shown.site.annexes.clear();
    // Central workshop can receive buses from all depots; other yards show only their home buses.
    shown.fleet.retain(|v|v.depot_id==actual || (actual==0 && v.in_workshop(&shown.date)));
    if actual!=0 {shown.fleet.retain(|v|!v.in_workshop(&shown.date));}
    shown
}
