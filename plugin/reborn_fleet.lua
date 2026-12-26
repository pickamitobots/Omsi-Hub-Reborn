-- Reborn's fallback for official openOMSI. Never used by the bundled engine or
-- an ordinary free drive. The launcher owns the roster; the game owns AI routing.
local M = {}
local EVERY, DAY, NEAR, WINDOW = 2, 86400, 45, 120
local company, issued, enabled, off_key
local wait, elapsed = 0, 0
local spawned, observed, retry = {}, {}, {}
local reported = {}
local exact, translations, by_departure = false, {}, {}
local resolve
local cached_text, cached_fleet, cached_plan, cached_complete

local function safe(f, ...)
  if type(f) ~= "function" then return nil end
  local ok, a, b = pcall(f, ...)
  if ok then return a, b end
  return nil, tostring(a)
end

local function log_once(key, message)
  if reported[key] then return end
  reported[key] = true
  safe(omsi.log, "[reborn fleet] " .. message)
end

local function norm(s)
  return tostring(s or ""):gsub("\\", "/"):gsub("^%./", ""):match("^%s*(.-)%s*$"):lower()
end

local function same_map(a, b)
  a, b = norm(a), norm(b)
  return a ~= "" and b ~= "" and (a == b or a:sub(-#b-1) == "/" .. b or b:sub(-#a-1) == "/" .. a)
end

local function tour_key(line, tour)
  return norm(line) .. "|" .. norm(tour)
end

local function day_matches(info, date)
  local y, m, d = tostring(date or ""):match("^(%d%d%d%d)%-(%d%d)%-(%d%d)$")
  y, m, d = tonumber(y), tonumber(m), tonumber(d)
  if not (y and m and d and m >= 1 and m <= 12) then return false end
  local month = {31, (y % 4 == 0 and (y % 100 ~= 0 or y % 400 == 0)) and 29 or 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31}
  if d < 1 or d > month[m] then return false end
  for i = 1, m - 1 do d = d + month[i] end
  return tonumber(info.year) == y and tonumber(info.day) == d
end

local function file(name)
  local text = safe(omsi.files.read, name)
  if type(text) ~= "string" or #text == 0 then return nil end
  if name == "fleet.json" and text == cached_text then return cached_fleet end
  local value = safe(omsi.json.decode, text)
  if type(value) ~= "table" then return nil end
  if name == "fleet.json" then cached_text, cached_fleet, cached_plan = text, value, nil end
  return value
end

local function active()
  local s = file("reborn_fleet_session.json")
  local now = omsi.util and safe(omsi.util.now)
  return s and s.issued == issued and s.company == company and type(now) == "number"
    and type(s.at) == "number" and now >= s.at - 5 and now - s.at <= 30
end

function M.setup(_, assignment)
  company, issued = assignment and assignment.reborn_external_company, assignment and assignment.issued
  enabled = type(company) == "string" and company ~= "" and omsi.files and omsi.json and omsi.timetable and omsi.traffic
    and type(omsi.timetable.tour) == "function" and type(omsi.timetable.buses) == "function"
    and type(omsi.traffic.spawn_on_trip) == "function" and type(omsi.traffic.remove) == "function"
  if not enabled then log_once("api", "The installed openOMSI has no fleet spawn API; leaving its normal traffic alone.") end
  if enabled then
    local f = file("fleet.json")
    if f and f.company == company and f.exact == true and type(f.trips) == "table" then cached_plan, cached_complete = resolve(f) end
  end
end

-- Resolve exact scheduled departure to the stock game's 1-based trip number.
-- Do not substitute another line/tour when a custom roster has no game timetable entry.
resolve = function(f)
  local plan, by_tour, complete = {}, {}, true
  exact, translations, by_departure = f.exact == true, {}, {}
  for _, row in ipairs(f.trips) do
    if type(row) ~= "table" or type(row.line) ~= "string" or type(row.tour) ~= "string" then return nil end
    local k = tour_key(row.line, row.tour)
    if k ~= off_key then
      if exact then
        if type(row.ai_line) == "string" and row.ai_line ~= "" and type(row.ai_tour) == "string" and row.ai_tour ~= ""
          and type(row.ai_trip) == "number" and type(row.departure) == "number" then
          local tk = tour_key(row.ai_line, row.ai_tour)
          local key = tk .. "|" .. tostring(math.floor(row.ai_trip))
          plan[key] = { key = key, tour_key = tk, line = row.ai_line, tour = row.ai_tour,
            number = row.ai_trip, departure = row.departure, delay = tonumber(row.delay) or 0 }
          translations[key] = { row.line, row.tour, row.source_trip, row.vehicle_id }
          by_departure[norm(row.ai_tour) .. "|" .. tostring(math.floor(row.departure + 0.5))] = key
        else
          log_once("binding:" .. k, "Roster changed: restart the duty to apply the new vehicle assignment for " .. row.line .. "/" .. row.tour)
        end
      else
      if by_tour[k] == nil then by_tour[k] = safe(omsi.timetable.tour, row.line, row.tour) or false end
      local t = by_tour[k]
      local matched = false
      if type(t) == "table" and t.today ~= false and type(t.trips) == "table" then
        for _, trip in ipairs(t.trips) do
          if type(trip.number) == "number" and trip.number >= 1 and type(trip.departure) == "number"
            and (row.departure == nil or (type(row.departure) == "number" and math.abs(row.departure - trip.departure) < 1)) then
            local key = k .. "|" .. tostring(trip.number)
            plan[key] = { key = key, tour_key = k, line = row.line, tour = row.tour, number = trip.number,
              departure = trip.departure, delay = tonumber(row.delay) or 0 }
            matched = true
          end
        end
      end
      if not matched then complete = false; log_once("missing:" .. k, "Cannot resolve timetable trip " .. row.line .. "/" .. row.tour) end
      end
    end
  end
  return plan, complete
end

function M.translate(line, tour, trip, departure)
  if not exact then return line, tour, trip end
  local key = type(departure) == "number" and by_departure[norm(tour) .. "|" .. tostring(math.floor(departure + 0.5))]
  local row = key and translations[key]
  if row then return row[1], row[2], row[3], row[4] end
  return nil
end

local function bus_trip(b, plan)
  if exact then
    local key = type(b.departure) == "number" and by_departure[norm(b.tour) .. "|" .. tostring(math.floor(b.departure + 0.5))]
    return key and plan[key] and key or nil
  end
  local k = tour_key(b.line, b.tour)
  local own = spawned[b.id]
  if own and plan[own] and plan[own].tour_key == k and tonumber(b.trip) == plan[own].number then return own end
  -- The game's numbered trip is independent of lateness. A late natural bus is
  -- still the scheduled bus, even if its reported departure is no longer close.
  if tonumber(b.trip) then
    local numbered = k .. "|" .. tostring(math.floor(tonumber(b.trip)))
    if plan[numbered] then return numbered end
  end
  if type(b.departure) ~= "number" then return nil end
  for key, t in pairs(plan) do
    if t.tour_key == k and (tonumber(b.trip) == nil or tonumber(b.trip) == t.number) then
      local delta = (b.departure - t.departure) % DAY
      if delta < NEAR or delta > DAY - NEAR then return key end
    end
  end
  return nil
end

function M.tick(seconds, is_company)
  if not enabled or not is_company then return end
  elapsed, wait = elapsed + seconds, wait - seconds
  if wait > 0 then return end
  wait = EVERY
  -- The heartbeat is only written for a running official fallback owned by Reborn.
  -- No valid heartbeat, company, map or service date: do not touch the game's traffic.
  if not active() then return end
  local f = file("fleet.json")
  local info = safe(omsi.info)
  if not f or f.company ~= company or type(f.trips) ~= "table" or type(info) ~= "table"
    or not same_map(info.map_path, f.map) or not day_matches(info, f.date)
    or type(info.clock) ~= "number" or info.paused == true then return end
  if not cached_plan or not f.exact then cached_plan, cached_complete = resolve(f) end
  local plan, complete = cached_plan, cached_complete
  if not plan then return end
  local buses = safe(omsi.timetable.buses)
  if type(buses) ~= "table" then return end
  local present = {}
  -- Prefer the bus already spawned by this module when both it and the stock scheduler
  -- produce the same trip. Never remove road cars, or unrelated vehicles from traffic.list.
  local removed = 0
  -- The company owns incident state. In the official API there is no fire/particle
  -- control; identify the exact withdrawn trip, take its bus off the road and
  -- notify the driver. Never touch a vehicle just because its fleet number matches.
  local burned = {}
  for _, row in ipairs(type(f.fire_trips) == "table" and f.fire_trips or {}) do
    if type(row.ai_tour) == "string" and row.ai_tour ~= "" and type(row.departure) == "number" and type(row.vehicle_id) == "number" then
      burned[norm(row.ai_tour) .. "|" .. tostring(math.floor(row.departure + 0.5))] = row
    end
  end
  for _, b in ipairs(buses) do
    if type(b) == "table" and b.id ~= nil then
      local k = bus_trip(b, plan)
      if k then
        observed[k] = true
        if not present[k] or spawned[b.id] == k then present[k] = b.id end
      end
    end
  end
  for _, b in ipairs(buses) do
    if type(b) == "table" and b.id ~= nil then
      local k = bus_trip(b, plan)
      local incident = exact and type(b.departure) == "number" and burned[norm(b.tour) .. "|" .. tostring(math.floor(b.departure + 0.5))]
      if (incident or (k and present[k] ~= b.id) or (not k and complete)) and removed < (exact and 1 or 4) then
        local id = b.id
        if incident then
          local key = "fire:" .. tostring(incident.vehicle_id)
          if not reported[key] then
            log_once(key, "Company bus " .. tostring(incident.number or "") .. " withdrawn after fire")
            if omsi.ui then safe(omsi.ui.toast, tostring(incident.fire_notice or ("Bus " .. tostring(incident.number or "") .. " withdrawn after fire.")), {icon="warning", color="#FF5F57", seconds=10}) end
          end
        end
        if exact and omsi.after then omsi.after(0, function() safe(omsi.traffic.remove, id) end)
        else safe(omsi.traffic.remove, id) end
        removed = removed + 1
      end
    end
  end
  -- The exact Chrono schedule is now the sole source of native AI departures.
  -- Attempting to spawn an additional 3D bus from a Lua callback can exceed
  -- openOMSI's plugin time budget, and can duplicate native departures.
  if exact then return end
  local due = {}
  for k, t in pairs(plan) do
    -- Let the native scheduler have the first opportunity; only start a missing bus close
    -- to its departure. The API starts at the beginning, not halfway along an old journey.
    local target = t.departure + math.max(0, t.delay)
    if not observed[k] and target < DAY and info.clock >= target + 15 and info.clock <= target + WINDOW
      and elapsed >= (retry[k] or 0) then due[#due + 1] = t end
  end
  table.sort(due, function(a, b) return a.departure < b.departure end)
  for i = 1, math.min(exact and 1 or 2, #due) do
    local t = due[i]
    retry[t.key] = elapsed + 10
    local id, reason = safe(omsi.traffic.spawn_on_trip, t.line, t.tour, t.number)
    if type(id) == "number" and id >= 0 then
      spawned[id], observed[t.key] = t.key, true
      safe(omsi.log, "[reborn fleet] started " .. t.line .. "/" .. t.tour .. "/" .. t.number .. " as AI " .. id)
    else
      log_once("spawn:" .. t.key, "Waiting to start " .. t.line .. "/" .. t.tour .. ": " .. tostring(reason))
    end
  end
end

function M.keep_off(line, tour)
  local k = tour_key(line, tour)
  if k ~= off_key then off_key, wait, cached_plan = k, 0, nil end
end

function M.stop()
  enabled = false
end

return M
