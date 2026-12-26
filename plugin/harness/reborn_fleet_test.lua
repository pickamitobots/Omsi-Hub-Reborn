-- Standalone Lua 5.4 smoke test for the stock openOMSI fleet module.
-- Run from the repository root: lua plugin/harness/reborn_fleet_test.lua
local function scenario(options)
  local calls, removed = {}, {}
  local info = {year=2026, day=299, clock=28940, map_path="maps/Grundorf/global.cfg"}
  local session = {issued=42, company="c1", at=100}
  local fleet = {company="c1", map=info.map_path, date="2026-10-26", trips={
    {line="5",tour="1",departure=28800,delay=120},
    {line="5",tour="2",departure=32400,delay=0}}}
  local buses = {{id=9,line="7",tour="1",trip=1,departure=28800}}
  local next_id = 1001
  omsi = {
    info=function() return info end,
    util={now=function() return 100 end},
    files={read=function(name) return name end},
    json={decode=function(name) if name=="fleet.json" then return fleet else return session end end},
    log=function() end,
    timetable={tour=function(line,tour) return {today=true,trips={{number=1,departure=tour=="1" and 28800 or 32400}}} end,
      buses=function() return buses end},
    traffic={remove=function(id) removed[#removed+1]=id; return true end,
      spawn_on_trip=function(line,tour,trip) calls[#calls+1]={line,tour,trip}; return next_id end},
  }
  if options then options(info,session,fleet,omsi) end
  local module = dofile("plugin/reborn_fleet.lua")
  module.setup({}, {reborn_external_company="c1",issued=42})
  return module, calls, removed, function(b) buses=b end, info, session, fleet
end

local m, calls, removed, buses, info, session = scenario()
m.tick(1,true)
assert(#calls==1 and calls[1][1]=="5" and calls[1][2]=="1" and calls[1][3]==1)
assert(#removed==1 and removed[1]==9)
buses({{id=1001,line="5",tour="1",trip=1,departure=28940}, {id=12,line="5",tour="1",trip=1,departure=28800}})
m.tick(5,true); m.tick(5,true)
assert(#calls==1 and removed[#removed]==12)
for _,id in ipairs(removed) do assert(id~=1001) end
session.at=0; buses({{id=33,line="7",tour="1",trip=1,departure=28800}})
local n=#removed; m.tick(5,true); assert(#removed==n)

for _, change in ipairs({
  function(i,s,f) f.map="maps/Spandau/global.cfg" end,
  function(i,s,f) f.company="other" end,
  function(i,s,f) i.day=300 end,
  function(i,s,f) s.issued=1 end,
  function(i,s,f,o) o.traffic.spawn_on_trip=nil end,
}) do
  local p,c,r=scenario(change); p.tick(5,true); assert(#c==0 and #r==0)
end

local p,c,r,stock = scenario()
stock({{id=44,line="5",tour="1",trip=1,departure=29000}})
p.tick(1,true); assert(#c==0 and #r==0, "late native trip stays on the road")

local p,c,r = scenario(function(i,s,f,o) o.timetable.tour=function() return nil end end)
p.tick(1,true); assert(#c==0 and #r==0, "unresolved timetable does not suppress stock buses")

local p,c,r = scenario(function(i) i.clock=28805 end)
p.tick(1,true); assert(#c==0, "never starts a trip before it is due")

local p,c,r,native = scenario(function(i,s,f,o)
  f.exact=true
  f.trips[1].ai_line="rb_ai_42_0"; f.trips[1].ai_tour="rb42_0_1"; f.trips[1].ai_trip=1; f.trips[1].source_trip=3
  f.trips[2].ai_line="rb_ai_42_1"; f.trips[2].ai_tour="rb42_1_1"; f.trips[2].ai_trip=1; f.trips[2].source_trip=2
  o.timetable.tour=function() error("exact mode must not fetch large timetable") end
end)
native({{id=45,line="5",tour="rb42_0_1",trip="5 Markt-Bf",departure=28800,number="0031"},
  {id=46,line="5",tour="1",trip="5 Markt-Bf",departure=28800}})
p.tick(1,true)
assert(#c==0 and #r==1 and r[1]==46, "keep exact depot bus, remove the original stock bus")
local line,tour,trip=p.translate("5","rb42_0_1","5 Markt-Bf",28800)
assert(line=="5" and tour=="1" and trip==3)
assert(p.translate("5","1","5 Markt-Bf",28800)==nil)
native({})
p.tick(5,true)
assert(#c==0, "exact mode leaves native departures to the isolated Chrono timetable")

local alerts = 0
local p,c,r,native,_,session,fleet = scenario(function(i,s,f,o)
  f.exact=true
  f.trips[1].ai_line="rb_ai_42_0"; f.trips[1].ai_tour="rb42_0_1"; f.trips[1].ai_trip=1; f.trips[1].source_trip=3; f.trips[1].vehicle_id=12; f.trips[1].number="31"
  f.trips[2].ai_line="rb_ai_42_1"; f.trips[2].ai_tour="rb42_1_1"; f.trips[2].ai_trip=1; f.trips[2].source_trip=2; f.trips[2].vehicle_id=13
  o.ui={toast=function() alerts=alerts+1 end}
end)
local _,_,_,vehicle_id = p.translate("5","rb42_0_1",3,28800)
assert(vehicle_id==12, "traffic carries the exact fleet identity")
fleet.fire_trips={fleet.trips[1]}
native({{id=45,line="5",tour="rb42_0_1",departure=28800}, {id=46,line="5",tour="rb42_1_1",departure=32400}})
p.tick(1,true); p.tick(5,true)
assert(#r==2 and r[1]==45 and r[2]==45 and alerts==1, "withdraw the affected AI bus and warn once")
session.at=0; p.tick(5,true); assert(#r==2, "no withdrawal in a stale session")
print("Reborn fleet Lua smoke tests passed")
