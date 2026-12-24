-- Recording frames for GoldCandle preview stills: the real addon files build their windows against these, and
-- DUMP() returns every frame, texture and text with its anchors, size, colours and visibility, for render.py to draw.
-- Not a game client: no fonts, no events beyond what the scene fires, no layout (render.py does the anchors).
local OBJECTS = {}
local methods = {}

local function new(kind, parent, extra)
  local o = { _kind = kind, _parent = parent, _points = {}, _shown = true, _scripts = {}, _children = {}, _id = #OBJECTS + 1, _alpha = 1 }
  for k, v in pairs(extra or {}) do o["_" .. k] = v end
  OBJECTS[#OBJECTS + 1] = o
  if parent and parent._children then parent._children[#parent._children + 1] = o end
  -- Unknown methods (CamelCase) do nothing; unknown fields stay nil, as on a real frame.
  return setmetatable(o, { __index = function(_, k)
    if methods[k] then return methods[k] end
    if type(k) == "string" and k:match("^%u") then return function() return nil end end
    return nil
  end })
end

function methods.SetPoint(self, point, a, b, c, d)
  local rel, relPoint, x, y = self._parent, point, 0, 0
  if type(a) == "table" then rel = a; if type(b) == "string" then relPoint, x, y = b, c or 0, d or 0 else x, y = b or 0, c or 0 end
  elseif type(a) == "string" then rel = (type(rawget(_G, a)) == "table" and _G[a]) or self._parent; relPoint, x, y = b or point, c or 0, d or 0
  elseif type(a) == "number" then x, y = a, b or 0 end
  for i, p in ipairs(self._points) do if p.point == point then table.remove(self._points, i); break end end
  self._points[#self._points + 1] = { point = point, rel = rel and rel._id or nil, relPoint = relPoint, x = x, y = y }
end
function methods.SetAllPoints(self, rel)
  rel = rel or self._parent
  self._points = {}
  self:SetPoint("TOPLEFT", rel, "TOPLEFT", 0, 0)
  self:SetPoint("BOTTOMRIGHT", rel, "BOTTOMRIGHT", 0, 0)
end
function methods.ClearAllPoints(self) self._points = {} end
function methods.SetSize(self, w, h) self._width, self._height = w, h end
function methods.SetWidth(self, w) self._width = w end
function methods.SetHeight(self, h) self._height = h end
function methods.GetWidth(self) return self._width or 0 end
function methods.GetHeight(self) return self._height or (self._kind == "frame" and self._parent and self._parent._height) or 0 end
function methods.Show(self) self._shown = true end
function methods.Hide(self) self._shown = false end
function methods.SetShown(self, v) self._shown = v and true or false end
function methods.IsShown(self) return self._shown end
function methods.IsVisible(self) local o = self; while o do if not o._shown then return false end; o = o._parent end; return true end
function methods.SetAlpha(self, a) self._alpha = a end
function methods.SetEnabled(self, v) self._disabled = not v end
function methods.Enable(self) self._disabled = false end
function methods.Disable(self) self._disabled = true end
function methods.IsEnabled(self) return not self._disabled end
function methods.SetScript(self, name, fn) self._scripts[name] = fn end
function methods.GetScript(self, name) return self._scripts[name] end
function methods.HookScript(self, name, fn) self._scripts[name] = self._scripts[name] or fn end
function methods.SetBackdrop(self, b) self._backdrop = b and true or nil end
function methods.SetBackdropColor(self, r, g, b, a) self._bg = { r, g, b, a or 1 } end
function methods.SetBackdropBorderColor(self, r, g, b, a) self._edge = { r, g, b, a or 1 } end
function methods.SetColorTexture(self, r, g, b, a) self._color = { r, g, b, a or 1 }; self._texture = nil end
function methods.SetTexture(self, t) self._texture = t; self._color = nil end
function methods.SetStatusBarColor(self, r, g, b, a) self._barColor = { r, g, b, a or 1 } end
function methods.SetMinMaxValues(self, lo, hi) self._minV, self._maxV = lo, hi end
function methods.SetValue(self, v) self._value = v end
function methods.SetText(self, t) self._text = t ~= nil and tostring(t) or "" end
function methods.GetText(self) return self._text or "" end
function methods.SetFormattedText(self, f, ...) self._text = string.format(f, ...) end
function methods.SetTextColor(self, r, g, b) self._textColor = { r, g, b } end
function methods.SetJustifyH(self, j) self._justifyH = j end
function methods.SetJustifyV(self, j) self._justifyV = j end
function methods.SetWordWrap(self, w) self._wrap = w end
function methods.SetFontObject(self, f) self._font = f end
function methods.GetStringWidth(self) -- the words only, not their colour codes
  local words = (self._text or ""):gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")
  return #words * 6
end
function methods.IsTruncated() return false end
function methods.HasFocus() return false end
function methods.GetEffectiveScale() return 1 end
function methods.GetScale() return 1 end
function methods.GetName(self) return self._name end
function methods.CreateTexture(self, _, layer) return new("texture", self, { layer = layer or "ARTWORK" }) end
function methods.CreateFontString(self, _, layer, font) return new("text", self, { layer = layer or "OVERLAY", font = font or "GameFontNormal", text = "" }) end
function methods.GetParent(self) return self._parent end
function methods.SetParent(self, p) self._parent = p end
function methods.GetPoint(self, i)
  local p = self._points[i or 1]
  if p then return p.point, nil, p.relPoint, p.x, p.y end
end

UIParent = new("frame", nil, { width = WIDTH or 1700, height = HEIGHT or 900, name = "UIParent" })
function UIParent.GetWidth() return UIParent._width end
function UIParent.GetHeight() return UIParent._height end
WorldFrame = UIParent

local FRAMES_ALL = {}
function CreateFrame(ftype, name, parent, template)
  local o = new("frame", parent or UIParent, { ftype = ftype, name = name, template = template })
  if name then _G[name] = o end
  FRAMES_ALL[#FRAMES_ALL + 1] = o
  return o
end
FRAMES = FRAMES_ALL
function fire_event(event, ...)
  for _, f in ipairs(FRAMES_ALL) do
    local fn = f._scripts.OnEvent
    if fn then fn(f, event, ...) end
  end
end

-- One JSON document with everything render.py needs.
local function esc(s)
  local out = {}
  for i = 1, #s do
    local b = s:byte(i)
    if b < 32 or b == 34 or b == 92 then out[#out + 1] = string.format("\\u%04x", b) else out[#out + 1] = string.char(b) end
  end
  return table.concat(out)
end
local function val(v)
  local t = type(v)
  if t == "nil" then return "null" end
  if t == "boolean" or t == "number" then return tostring(v) end
  if t == "string" then return '"' .. esc(v) .. '"' end
  if t == "table" then
    if v[1] ~= nil or next(v) == nil then
      local out = {}
      for i = 1, #v do out[i] = val(v[i]) end
      return "[" .. table.concat(out, ",") .. "]"
    end
    local out = {}
    for k, x in pairs(v) do out[#out + 1] = '"' .. esc(tostring(k)) .. '":' .. val(x) end
    return "{" .. table.concat(out, ",") .. "}"
  end
  return "null"
end
function DUMP()
  local out = {}
  for _, o in ipairs(OBJECTS) do
    out[#out + 1] = val({ id = o._id, kind = o._kind, ftype = o._ftype, template = o._template, name = o._name,
      parent = o._parent and o._parent._id or nil, points = o._points, width = o._width, height = o._height, shown = o._shown,
      bg = o._bg, edge = o._edge, backdrop = o._backdrop, color = o._color, texture = o._texture ~= nil and tostring(o._texture) or nil,
      layer = o._layer, text = o._text, textColor = o._textColor, font = o._font, justifyH = o._justifyH, wrap = o._wrap,
      alpha = o._alpha, disabled = o._disabled, barColor = o._barColor, value = o._value, maxV = o._maxV })
  end
  return "[" .. table.concat(out, ",\n") .. "]"
end
