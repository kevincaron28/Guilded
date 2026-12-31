-- Recording frames for the Guilded preview stills: the real addon files build their windows against these. Unlike the
-- test doubles, they measure: a frame knows its rectangle from its anchors, and a text its width and wrapped height from
-- FONT_WIDTHS (dump.mjs: widths calibrated on in-game captures). DUMP() returns every visible frame, texture and text
-- with its rectangle, for render.py to draw. Not a game client: no game art, no protected calls, no animations.
local OBJECTS, STAMP = {}, 0
local methods = {}
local STRATA = { WORLD = 0, BACKGROUND = 1, LOW = 2, MEDIUM = 3, HIGH = 4, DIALOG = 5, FULLSCREEN = 6, FULLSCREEN_DIALOG = 7, TOOLTIP = 8 }
local function dirty() STAMP = STAMP + 1 end

FONT_OBJECTS = {
  GameFontNormalHuge = { 20, 1, 0.82, 0 }, GameFontNormalLarge = { 16, 1, 0.82, 0 }, GameFontNormal = { 12, 1, 0.82, 0 }, GameFontNormalSmall = { 10, 1, 0.82, 0 },
  GameFontHighlightLarge = { 16, 1, 1, 1 }, GameFontHighlight = { 12, 1, 1, 1 }, GameFontHighlightSmall = { 10, 1, 1, 1 },
  GameFontDisable = { 12, 0.5, 0.5, 0.5 }, GameFontDisableSmall = { 10, 0.5, 0.5, 0.5 }, GameFontDisableLarge = { 16, 0.5, 0.5, 0.5 },
  GameFontGreen = { 12, 0.1, 1, 0.1 }, GameFontGreenSmall = { 10, 0.1, 1, 0.1 }, GameFontRed = { 12, 1, 0.1, 0.1 }, GameFontRedSmall = { 10, 1, 0.1, 0.1 },
  ChatFontNormal = { 14, 1, 1, 1 }, NumberFontNormal = { 14, 1, 1, 1 }, NumberFontNormalSmall = { 12, 1, 1, 1 }, GameTooltipText = { 12, 1, 1, 1 },
}
for name, f in pairs(FONT_OBJECTS) do _G[name] = { fontName = name, GetFont = function() return "Fonts\\FRIZQT__.TTF", f[1], "" end } end

local function fontOf(o)
  local name = o._font
  if o._button then
    local b = o._button
    name = (b._disabled and b._fontDisabled) or b._fontNormal or name
  end
  local f = FONT_OBJECTS[name or ""] or FONT_OBJECTS.GameFontNormal
  return o._size or f[1], o._textColor or { f[2], f[3], f[4] }, name
end

-- Width of one line, colour codes and textures taken out.
local function plain(text)
  text = text:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", ""):gsub("|H.-|h(.-)|h", "%1")
  text = text:gsub("|T.-|t", "\1"):gsub("|A.-|a", "\1"):gsub("||", "|")
  return text
end
-- TEXT_WIDER (dump.mjs --wider): the game rounds every letter to whole pixels, so its lines come out up to 11% wider than this
-- table in a window below 100% (measured on the game check's own captures, 31 December 2026).
local function lineWidth(text, size)
  local w, k = 0, (size <= 10 and 1.06 or size <= 12 and 0.99 or 0.96) * (TEXT_WIDER or 1)
  for ch in plain(text):gmatch("[%z\1-\127\194-\244][\128-\191]*") do
    w = w + (ch == "\1" and 1.2 or (FONT_WIDTHS[ch] or 0.6) * k) * size
  end
  return w
end
-- Lines of a text at a width (nil: no wrap), as { text, ... } with the colour code open at each line's start.
local function wrapText(text, size, width)
  local out = {}
  for raw in (text .. "\n"):gmatch("(.-)\n") do
    if not width or width <= 0 or lineWidth(raw, size) <= width + 0.5 then out[#out + 1] = raw
    else
      local current
      for word in raw:gmatch("%S+%s*") do
        local try = (current or "") .. word
        if current and lineWidth(try:gsub("%s+$", ""), size) > width then out[#out + 1] = current; current = word else current = try end
      end
      out[#out + 1] = current or ""
    end
  end
  local open = ""
  for i, line in ipairs(out) do
    local start = open
    for code in line:gmatch("|c%x%x%x%x%x%x%x%x") do open = code end
    local lastC, lastR = 0, 0
    for p in line:gmatch("()|c%x%x%x%x%x%x%x%x") do lastC = p end
    for p in line:gmatch("()|r") do lastR = p end
    if lastR > lastC then open = "" end
    out[i] = start .. line
  end
  return out
end

local function runScript(o, name, ...)
  local fn = o._scripts and o._scripts[name]
  if fn then
    local ok, err = pcall(fn, o, ...)
    if not ok then ERRORS = ERRORS or {}; ERRORS[#ERRORS + 1] = name .. ": " .. tostring(err) end
  end
end

local mt = { __index = function(_, k)
  if methods[k] then return methods[k] end
  if type(k) == "string" and k:match("^[A-Z]") and not METHOD_MISSING[k] then return function() return nil end end
  return nil
end }
-- Fields the addon reads to find a template's parts: absent, not a silent function.
METHOD_MISSING = {}
for _, k in ipairs({ "TitleText", "CloseButton", "NineSlice", "Inset", "Bg", "TitleBg", "TopTileStreaks", "PortraitContainer", "ScrollBar", "ScrollUpButton",
  "ScrollDownButton", "Left", "Middle", "Right", "LeftDisabled", "MiddleDisabled", "RightDisabled", "Background", "Track", "Top", "Bottom", "Text", "text",
  "Low", "High", "Icon", "Border", "Button", "Tabs", "Center", "SetAtlas", "SetAttribute", "Mid" }) do METHOD_MISSING[k] = true end

local function new(kind, parent, extra)
  local o = { _kind = kind, _parent = parent, _points = {}, _shown = true, _scripts = {}, _children = {}, _id = #OBJECTS + 1, _alpha = 1 }
  for k, v in pairs(extra or {}) do o["_" .. k] = v end
  OBJECTS[#OBJECTS + 1] = o
  if parent and parent._children then parent._children[#parent._children + 1] = o end
  dirty()
  return setmetatable(o, mt)
end

-- ------------------------------------------------------------------ geometry (y grows upwards, as in the game)
-- Rectangles are in screen units; sizes, offsets and fonts are in the frame's own scale (SetScale, passed down to its children).
local rect
local function scaleOf(o) local k = 1; while o do k = k * (o._scale or 1); o = o._parent end; return k end
local function anchor(r, p)
  local x = p:find("LEFT") and r[1] or p:find("RIGHT") and r[3] or (r[1] + r[3]) / 2
  local y = p:find("TOP") and r[4] or p:find("BOTTOM") and r[2] or (r[2] + r[4]) / 2
  return x, y
end
local function textWidthLimit(o)
  if o._width and o._width > 0 then return o._width end
  local k = scaleOf(o)
  local l, r
  for _, p in ipairs(o._points) do
    local rel = p.rel or o._parent
    local rr = rel and rect(rel)
    if rr then
      local x = anchor(rr, p.relPoint) + p.x * k
      if p.point:find("LEFT") then l = x elseif p.point:find("RIGHT") then r = x end
    end
  end
  return l and r and math.max(1, (r - l) / k) or nil
end
local function textLines(o)
  local size = fontOf(o)
  local limit = textWidthLimit(o)
  if o._wrap == false then
    local first = ((o._text or "") .. "\n"):match("(.-)\n")
    return { first }, size, limit
  end
  return wrapText(o._text or "", size, limit), size, limit
end
local function naturalHeight(o)
  if (o._text or "") == "" then return 0.01 end
  local lines, size = textLines(o)
  return #lines * size + (#lines - 1) * (o._spacing or 0)
end
rect = function(o)
  if o._rectStamp == STAMP then return o._rect end
  o._rectStamp, o._rect = STAMP, nil
  if not o._parent and #o._points == 0 then o._rect = { 0, 0, o._width or 0, o._height or 0 }; return o._rect end
  local k = scaleOf(o)
  if o._scrollHost then
    local s = rect(o._scrollHost); if not s then return nil end
    local w, h = o._width and o._width * k or (s[3] - s[1]), o._height and o._height * k or (s[4] - s[2])
    local top = s[4] + (o._scrollHost._vscroll or 0) * k
    o._rect = { s[1], top - h, s[1] + w, top }
    return o._rect
  end
  local l, r, cx, t, b, cy
  for _, p in ipairs(o._points) do
    local rel = p.rel or o._parent or UIParent
    local rr = rect(rel)
    if rr then
      local x, y = anchor(rr, p.relPoint); x, y = x + p.x * k, y + p.y * k
      if p.point:find("LEFT") then l = x elseif p.point:find("RIGHT") then r = x else cx = x end
      if p.point:find("TOP") then t = y elseif p.point:find("BOTTOM") then b = y else cy = y end
    end
  end
  if #o._points == 0 then
    if o._kind == "frame" or o._isText == nil then return nil end
  end
  local w, h = o._width, o._height
  if o._kind == "text" then
    if not w or w == 0 then w = 0; local size = fontOf(o); for line in ((o._text or "") .. "\n"):gmatch("(.-)\n") do w = math.max(w, lineWidth(line, size)) end end
    if not h or h == 0 then h = naturalHeight(o) end
  end
  w, h = (w or 0) * k, (h or 0) * k
  -- A left (right) edge with a centre anchor: WoW mirrors; good enough to use the width.
  if l and r then elseif l then r = l + w elseif r then l = r - w elseif cx then l, r = cx - w / 2, cx + w / 2 else return nil end
  if t and b then elseif t then b = t - h elseif b then t = b + h elseif cy then b, t = cy - h / 2, cy + h / 2 else return nil end
  -- SetClampedToScreen: the game moves the frame back onto the screen.
  if o._clamped and UIParent and o ~= UIParent then
    local s = rect(UIParent)
    if s then
      local dx = r > s[3] and s[3] - r or l < s[1] and s[1] - l or 0
      local dy = t > s[4] and s[4] - t or b < s[2] and s[2] - b or 0
      l, r, b, t = l + dx, r + dx, b + dy, t + dy
    end
  end
  o._rect = { l, b, r, t }
  return o._rect
end

function methods.SetPoint(self, point, a, b, c, d)
  local rel, relPoint, x, y = self._parent, point, 0, 0
  if type(a) == "table" then rel = a; if type(b) == "string" then relPoint, x, y = b, c or 0, d or 0 else x, y = b or 0, c or 0 end
  elseif type(a) == "string" then
    if type(rawget(_G, a)) == "table" then rel = _G[a]; relPoint, x, y = b or point, c or 0, d or 0 else relPoint, x, y = a, b or 0, c or 0 end
  elseif type(a) == "number" then x, y = a, b or 0
  elseif type(b) == "string" then rel, relPoint, x, y = UIParent, b, c or 0, d or 0 end
  for i, p in ipairs(self._points) do if p.point == point then table.remove(self._points, i); break end end
  self._points[#self._points + 1] = { point = point, rel = rel, relPoint = relPoint, x = x, y = y }
  dirty()
end
function methods.SetClampedToScreen(self, on) self._clamped = on and true or false; dirty() end
function methods.SetAllPoints(self, rel)
  rel = type(rel) == "table" and rel or self._parent
  self._points = {}
  methods.SetPoint(self, "TOPLEFT", rel, "TOPLEFT", 0, 0)
  methods.SetPoint(self, "BOTTOMRIGHT", rel, "BOTTOMRIGHT", 0, 0)
end
function methods.ClearAllPoints(self) self._points = {}; dirty() end
function methods.GetNumPoints(self) return #self._points end
function methods.GetPoint(self, i)
  local p = self._points[i or 1]
  if not p then return end
  -- The game keeps offsets in screen pixels: at any window size but 100% they come back a hair off (113.99999 for 114).
  local off = scaleOf(self) == 1 and 1 or 1 - 1 / 2 ^ 20
  return p.point, p.rel, p.relPoint, p.x * off, p.y * off
end
local function sized(self, w, h)
  local changed = (w and w ~= self._width) or (h and h ~= self._height)
  if w then self._width = w end
  if h then self._height = h end
  dirty()
  if changed and self._kind == "frame" then runScript(self, "OnSizeChanged", self._width or 0, self._height or 0) end
end
function methods.SetSize(self, w, h) sized(self, w, h or w) end
function methods.SetWidth(self, w) sized(self, w) end
function methods.SetHeight(self, h) sized(self, nil, h) end
function methods.GetWidth(self) local r = rect(self); return r and (r[3] - r[1]) / scaleOf(self) or self._width or 0 end
function methods.GetHeight(self) local r = rect(self); return r and (r[4] - r[2]) / scaleOf(self) or self._height or 0 end
function methods.GetSize(self) return methods.GetWidth(self), methods.GetHeight(self) end
function methods.GetLeft(self) local r = rect(self); return r and r[1] / scaleOf(self) end
function methods.GetRight(self) local r = rect(self); return r and r[3] / scaleOf(self) end
function methods.GetTop(self) local r = rect(self); return r and r[4] / scaleOf(self) end
function methods.GetBottom(self) local r = rect(self); return r and r[2] / scaleOf(self) end
function methods.GetCenter(self) local r = rect(self); if r then local k = scaleOf(self); return (r[1] + r[3]) / 2 / k, (r[2] + r[4]) / 2 / k end end

-- ------------------------------------------------------------------ visibility
local function visible(o) while o do if not o._shown then return false end; o = o._parent end; return true end
local function fireShown(o, name)
  runScript(o, name)
  for _, c in ipairs({ unpack(o._children) }) do if c._kind == "frame" and c._shown then fireShown(c, name) end end
end
function methods.Show(self)
  if self._shown then return end
  self._shown = true
  if self._kind == "frame" and visible(self) then fireShown(self, "OnShow") end
end
function methods.Hide(self)
  if not self._shown then return end
  local was = visible(self)
  self._shown = false
  if self._kind == "frame" and was then fireShown(self, "OnHide") end
end
function methods.SetShown(self, v) if v then methods.Show(self) else methods.Hide(self) end end
function methods.IsShown(self) return self._shown end
function methods.IsVisible(self) return visible(self) end
function methods.SetAlpha(self, a) self._alpha = a end
function methods.GetAlpha(self) return self._alpha end
function methods.SetParent(self, p)
  if self._parent and self._parent._children then for i, c in ipairs(self._parent._children) do if c == self then table.remove(self._parent._children, i) break end end end
  self._parent = p
  if p and p._children then p._children[#p._children + 1] = self end
  dirty()
end
function methods.GetParent(self) return self._parent end
function methods.GetName(self) return self._name end
function methods.GetObjectType(self) return self._kind == "text" and "FontString" or self._kind == "texture" and "Texture" or self._ftype or "Frame" end
function methods.IsObjectType(self, t) return methods.GetObjectType(self) == t end
function methods.GetChildren(self) local out = {}; for _, c in ipairs(self._children) do if c._kind == "frame" then out[#out + 1] = c end end; return unpack(out) end
function methods.GetRegions(self) local out = {}; for _, c in ipairs(self._children) do if c._kind ~= "frame" then out[#out + 1] = c end end; return unpack(out) end
function methods.SetFrameStrata(self, s) self._strata = s end
function methods.GetFrameStrata(self) local o = self; while o do if o._strata then return o._strata end; o = o._parent end; return "MEDIUM" end
function methods.SetFrameLevel(self, l) self._level = l end
function methods.GetFrameLevel(self) if self._level then return self._level end; return self._parent and methods.GetFrameLevel(self._parent) + 1 or 0 end
function methods.Raise(self) self._level = methods.GetFrameLevel(self) + 50 end
function methods.SetScale(self, k) self._scale = k; dirty() end
function methods.GetEffectiveScale(self) return scaleOf(self) end
function methods.GetScale(self) return self._scale or 1 end
function methods.IsProtected() return false end
function methods.IsForbidden() return false end
function methods.IsMouseOver() return false end
function methods.IsMovable() return true end

-- ------------------------------------------------------------------ scripts
function methods.SetScript(self, name, fn) self._scripts[name] = fn end
function methods.GetScript(self, name) return self._scripts[name] end
function methods.HasScript() return true end
function methods.HookScript(self, name, fn)
  local before = self._scripts[name]
  self._scripts[name] = before and function(...) before(...); fn(...) end or fn
end
function methods.Click(self, button) if not self._disabled then runScript(self, "OnClick", button or "LeftButton") end end

-- ------------------------------------------------------------------ regions
function methods.CreateTexture(self, name, layer, _, sub) return new("texture", self, { layer = layer or "ARTWORK", sub = sub or 0, name = name }) end
methods.CreateMaskTexture = methods.CreateTexture
function methods.CreateFontString(self, name, layer, font)
  if type(font) == "table" then font = font.fontName end
  return new("text", self, { layer = layer or "OVERLAY", sub = 0, font = font or "GameFontNormal", text = "", name = name, isText = true })
end
function methods.SetDrawLayer(self, layer, sub) self._layer, self._sub = layer, sub or 0 end
function methods.SetColorTexture(self, r, g, b, a) self._color = { r, g, b, a or 1 }; self._texture = nil end
function methods.SetTexture(self, t) if type(t) == "number" and t < 1 then return end; self._texture = t; self._color = nil end
function methods.GetTexture(self) return self._texture end
function methods.SetTexCoord(self, a, b, c, d, e, f, g, h) if e then self._coord = { a, g or e, b, d } ; self._coord = { math.min(a, e), math.max(a, e), math.min(b, d), math.max(b, d) } else self._coord = { a, b, c, d } end end
function methods.SetVertexColor(self, r, g, b, a) self._vertex = { r, g, b, a or 1 } end
function methods.SetBlendMode(self, m) self._blend = m end
function methods.SetDesaturated(self, d) self._desat = d and true or nil end
function methods.SetGradient(self, dir, a, b) if type(a) == "table" then self._gradient = { dir, { a.r, a.g, a.b, a.a or 1 }, { b.r, b.g, b.b, b.a or 1 } } end end
function CreateColor(r, g, b, a) return { r = r, g = g, b = b, a = a or 1 } end

-- ------------------------------------------------------------------ text
local function textObject(self)
  if self._kind == "text" or self._ftype == "EditBox" then return self end
  if not self._label then
    self._label = new("text", self, { layer = "ARTWORK", sub = 0, font = "GameFontNormal", text = "", isText = true })
    self._label._button = self
    methods.SetPoint(self._label, "CENTER", self, "CENTER", 0, 0)
  end
  return self._label
end
function methods.GetFontString(self) return textObject(self) end
function methods.SetFontString(self, f) self._label = f; f._button = self end
function methods.SetText(self, t)
  local o = textObject(self)
  local before = o._text
  o._text = t ~= nil and tostring(t) or ""
  dirty()
  if self._ftype == "EditBox" and before ~= o._text then runScript(self, "OnTextChanged", false) end
end
function methods.GetText(self) return textObject(self)._text or "" end
function methods.SetFormattedText(self, f, ...) methods.SetText(self, string.format(f, ...)) end
function methods.Insert(self, t) methods.SetText(self, methods.GetText(self) .. t) end
function methods.GetNumber(self) return tonumber(methods.GetText(self)) or 0 end
function methods.SetNumber(self, n) methods.SetText(self, tostring(n)) end
function methods.SetTextColor(self, r, g, b) textObject(self)._textColor = { r, g, b } end
function methods.GetTextColor(self) local _, c = fontOf(textObject(self)); return c[1], c[2], c[3], 1 end
function methods.SetFont(self, file, size) local o = textObject(self); o._size = size; o._face = tostring(file); dirty(); return true end
function methods.GetFont(self) return "Fonts\\FRIZQT__.TTF", (fontOf(textObject(self))), "" end
function methods.SetFontObject(self, f) local o = textObject(self); o._font = type(f) == "table" and f.fontName or f; dirty() end
function methods.GetFontObject(self) return _G[textObject(self)._font or "GameFontNormal"] end
function methods.SetNormalFontObject(self, f) self._fontNormal = type(f) == "table" and f.fontName or f; dirty() end
function methods.SetDisabledFontObject(self, f) self._fontDisabled = type(f) == "table" and f.fontName or f; dirty() end
function methods.SetJustifyH(self, j) self._justifyH = j end
function methods.SetJustifyV(self, j) self._justifyV = j end
function methods.SetWordWrap(self, w) self._wrap = w and true or false; dirty() end
function methods.SetMaxLines(self, n) self._maxLines = n end
function methods.SetSpacing(self, s) self._spacing = s; dirty() end
function methods.GetSpacing(self) return self._spacing or 0 end
function methods.SetTextInsets(self, l, r, t, b) self._insets = { l, r, t, b } end
function methods.SetMultiLine(self, m) self._multi = m end
function methods.GetStringWidth(self)
  local o, w = textObject(self), 0
  local size = fontOf(o)
  for line in ((o._text or "") .. "\n"):gmatch("(.-)\n") do w = math.max(w, lineWidth(line, size)) end
  return w
end
methods.GetUnboundedStringWidth = methods.GetStringWidth
methods.GetTextWidth = methods.GetStringWidth
function methods.GetStringHeight(self) return naturalHeight(textObject(self)) end
function methods.GetNumLines(self) return #textLines(textObject(self)) end
function methods.GetLineHeight(self) return (fontOf(textObject(self))) end
function methods.IsTruncated(self)
  local lines, size, limit = textLines(self)
  if self._wrap == false then return limit ~= nil and lineWidth(lines[1], size) > limit end
  return self._height ~= nil and self._height > 0 and #lines * size > self._height + 2
end
function methods.HasFocus() return false end

-- ------------------------------------------------------------------ buttons, bars, scroll frames
function methods.SetEnabled(self, v) if v then methods.Enable(self) else methods.Disable(self) end end
function methods.Enable(self) self._disabled = false; runScript(self, "OnEnable") end
function methods.Disable(self) self._disabled = true; runScript(self, "OnDisable") end
function methods.IsEnabled(self) return not self._disabled end
function methods.GetButtonState() return "NORMAL" end
for _, state in ipairs({ "Normal", "Pushed", "Highlight", "Disabled", "Checked", "DisabledChecked" }) do
  local key = "_tex" .. state
  methods["Set" .. state .. "Texture"] = function(self, file)
    if file == nil or file == "" then return end
    if type(file) == "table" then self[key] = file; file._state = state; return end
    if not self[key] then self[key] = new("texture", self, { layer = state == "Highlight" and "HIGHLIGHT" or "ARTWORK", sub = 0, state = state }); methods.SetAllPoints(self[key], self) end
    methods.SetTexture(self[key], file)
  end
  methods["Get" .. state .. "Texture"] = function(self) return self[key] end
end
function methods.SetChecked(self, v) self._checked = v and true or false end
function methods.GetChecked(self) return self._checked or false end
function methods.LockHighlight(self) self._locked = true end
function methods.UnlockHighlight(self) self._locked = nil end
function methods.SetBackdrop(self, b) self._backdrop = b and true or nil end
function methods.SetBackdropColor(self, r, g, b, a) self._bg = { r, g, b, a or 1 } end
function methods.SetBackdropBorderColor(self, r, g, b, a) self._edge = { r, g, b, a or 1 } end
function methods.SetStatusBarColor(self, r, g, b, a) self._barColor = { r, g, b, a or 1 } end
function methods.SetStatusBarTexture(self, t) self._barTexture = type(t) == "string" and t or nil; self._barColor = self._barColor or { 1, 1, 1, 1 } end
function methods.GetStatusBarTexture(self) self._barTex = self._barTex or new("texture", self, { layer = "ARTWORK", sub = 0 }); return self._barTex end
function methods.SetMinMaxValues(self, lo, hi) self._minV, self._maxV = lo, hi end
function methods.GetMinMaxValues(self) return self._minV or 0, self._maxV or 0 end
function methods.SetValue(self, v) self._value = v; if self._scrollOwner then methods.SetVerticalScroll(self._scrollOwner, v) end end
function methods.GetValue(self) return self._value or 0 end
function methods.SetThumbTexture(self, file) if type(file) == "table" then self._thumb = file else self._thumb = self._thumb or new("texture", self, { layer = "OVERLAY", sub = 0 }); methods.SetTexture(self._thumb, file) end end
function methods.GetThumbTexture(self) return self._thumb end
function methods.SetScrollChild(self, child)
  if type(child) ~= "table" then return end
  if self._scrollChild and self._scrollChild ~= child then self._scrollChild._scrollHost = nil end
  if child._parent ~= self then methods.SetParent(child, self) end
  self._scrollChild = child; child._scrollHost = self; dirty()
end
function methods.GetScrollChild(self) return self._scrollChild end
function methods.SetVerticalScroll(self, v) self._vscroll = v; dirty() end
function methods.GetVerticalScroll(self) return self._vscroll or 0 end
function methods.GetVerticalScrollRange(self)
  if not self._scrollChild then return 0 end
  return math.max(0, methods.GetHeight(self._scrollChild) - methods.GetHeight(self))
end
function methods.SetClipsChildren(self, v) self._clips = v end
function methods.SetScrollOffset() end

-- ------------------------------------------------------------------ CreateFrame and the game templates it knows
WIDTH, HEIGHT = WIDTH or 1280, HEIGHT or 800
UIParent = new("frame", nil, { width = WIDTH, height = HEIGHT, name = "UIParent" })
WorldFrame = UIParent
function CreateFrame(ftype, name, parent, template)
  local o = new("frame", parent, { ftype = ftype, name = name, template = template })
  if name then _G[name] = o end
  FRAMES[#FRAMES + 1] = o
  template = template or ""
  if template:find("UIPanelScrollFrameTemplate") or template:find("ScrollFrameTemplate") then
    local bar = CreateFrame("Slider", name and (name .. "ScrollBar") or nil, o)
    bar._scrollOwner = o
    bar:SetWidth(16)
    bar:SetPoint("TOPLEFT", o, "TOPRIGHT", 6, -16); bar:SetPoint("BOTTOMLEFT", o, "BOTTOMRIGHT", 6, 16)
    bar.ScrollUpButton = CreateFrame("Button", nil, bar); bar.ScrollUpButton:SetSize(16, 16); bar.ScrollUpButton:SetPoint("BOTTOM", bar, "TOP", 0, 0)
    bar.ScrollDownButton = CreateFrame("Button", nil, bar); bar.ScrollDownButton:SetSize(16, 16); bar.ScrollDownButton:SetPoint("TOP", bar, "BOTTOM", 0, 0)
    for _, b in ipairs({ bar.ScrollUpButton, bar.ScrollDownButton }) do for _, s in ipairs({ "Normal", "Pushed", "Disabled", "Highlight" }) do b["Set" .. s .. "Texture"](b, "Interface\\Buttons\\UI-ScrollBar-" .. s) end end
    bar:SetThumbTexture("Interface\\Buttons\\UI-ScrollBar-Knob")
    o.ScrollBar = bar
  elseif template:find("BasicFrameTemplate") then
    o.TitleText = o:CreateFontString(nil, "OVERLAY", "GameFontNormal"); o.TitleText:SetPoint("TOP", o, "TOP", 0, -5)
    o.CloseButton = CreateFrame("Button", nil, o, "UIPanelCloseButton"); o.CloseButton:SetPoint("TOPRIGHT", o, "TOPRIGHT", 0, 0)
    o.CloseButton:SetScript("OnClick", function() o:Hide() end)
  elseif template == "UIPanelCloseButton" then o:SetSize(32, 32) end
  if ftype == "CheckButton" then
    for _, s in ipairs({ "Normal", "Pushed", "Highlight", "Checked", "DisabledChecked" }) do o["Set" .. s .. "Texture"](o, "Interface\\Buttons\\UI-CheckBox-" .. s) end
    if template:find("UICheckButtonTemplate") then o:SetSize(32, 32) end
  end
  if ftype == "EditBox" then o._text = ""; o._font = template:find("InputBox") and "ChatFontNormal" or "ChatFontNormal"; o._isText = true end
  return o
end
function fire_event(event, ...)
  for _, f in ipairs({ unpack(FRAMES) }) do runScript(f, "OnEvent", event, ...) end
end
function TICK(seconds) for _, f in ipairs({ unpack(FRAMES) }) do if visible(f) then runScript(f, "OnUpdate", seconds or 1) end end end
TIMERS = {}
C_Timer = { After = function(s, fn) TIMERS[#TIMERS + 1] = { s = s, fn = fn } end,
  NewTicker = function(s, fn) return { Cancel = function() end } end, NewTimer = function(s, fn) TIMERS[#TIMERS + 1] = { s = s, fn = fn }; return { Cancel = function() end } end }
-- Runs what the addon scheduled for later (up to `limit` seconds ahead), a few rounds deep.
function RUN_TIMERS(limit, rounds)
  for _ = 1, rounds or 3 do
    local list = TIMERS; TIMERS = {}
    for _, t in ipairs(list) do
      if (tonumber(t.s) or 0) <= (limit or 5) then local ok, err = pcall(t.fn); if not ok then ERRORS = ERRORS or {}; ERRORS[#ERRORS + 1] = "timer: " .. tostring(err) end end
    end
  end
end

Minimap = CreateFrame("Frame", "Minimap", UIParent); Minimap:SetSize(140, 140); Minimap:SetPoint("TOPRIGHT", UIParent, "TOPRIGHT", -20, -20); Minimap:Hide()
GameTooltip = CreateFrame("GameTooltip", "GameTooltip", UIParent, "GameTooltipTemplate"); GameTooltip:Hide()
UISpecialFrames = {}

-- ------------------------------------------------------------------ dump
local function esc(s)
  local out = {}
  for i = 1, #s do local b = s:byte(i); out[#out + 1] = (b < 32 or b == 34 or b == 92) and string.format("\\u%04x", b) or string.char(b) end
  return table.concat(out)
end
local function val(v)
  local t = type(v)
  if t == "nil" then return "null" elseif t == "boolean" then return tostring(v)
  elseif t == "number" then return (v ~= v or v == math.huge or v == -math.huge) and "0" or string.format("%.4f", v)
  elseif t == "string" then return '"' .. esc(v) .. '"'
  elseif t == "table" then
    if v[1] ~= nil or next(v) == nil then local out = {}; for i = 1, #v do out[i] = val(v[i]) end; return "[" .. table.concat(out, ",") .. "]" end
    local out = {}; for k, x in pairs(v) do out[#out + 1] = '"' .. esc(tostring(k)) .. '":' .. val(x) end
    return "{" .. table.concat(out, ",") .. "}"
  end
  return "null"
end
function DUMP()
  local out = {}
  local order = {}
  for _, o in ipairs(OBJECTS) do if o._kind == "frame" and visible(o) then order[#order + 1] = o end end
  table.sort(order, function(a, b)
    local sa, sb = STRATA[methods.GetFrameStrata(a)] or 3, STRATA[methods.GetFrameStrata(b)] or 3
    if sa ~= sb then return sa < sb end
    local la, lb = methods.GetFrameLevel(a), methods.GetFrameLevel(b)
    if la ~= lb then return la < lb end
    return a._id < b._id
  end)
  for _, f in ipairs(order) do
    local clip, alpha, o = nil, 1, f
    while o do
      alpha = alpha * (o._alpha or 1)
      if o._scrollHost or (o._parent and o._parent._clips) then
        local s = rect(o._scrollHost or o._parent)
        if s then clip = clip and { math.max(clip[1], s[1]), math.max(clip[2], s[2]), math.min(clip[3], s[3]), math.min(clip[4], s[4]) } or { s[1], s[2], s[3], s[4] } end
      end
      o = o._parent
    end
    if f._thumb and f._scrollOwner then
      local lo, hi = methods.GetMinMaxValues(f); local h = methods.GetHeight(f) - 30
      methods.ClearAllPoints(f._thumb); methods.SetPoint(f._thumb, "TOP", f, "TOP", 0, -(hi > lo and ((f._value or 0) - lo) / (hi - lo) or 0) * h)
    end
    local regions = {}
    for _, c in ipairs(f._children) do
      if c._kind ~= "frame" and c._shown and (c._alpha or 1) > 0 and (c._layer ~= "HIGHLIGHT" or f._locked) then
        local s = c._state
        local hide = s == "Pushed" or (s == "Highlight" and not f._locked) or (s == "Checked" and (not f._checked or f._disabled)) or (s == "DisabledChecked" and not (f._checked and f._disabled))
          or (s == "Disabled" and not f._disabled) or (s == "Normal" and f._disabled and f._texDisabled)
        if not hide then
          local r = rect(c)
          if r then
            local e = { id = c._id, kind = c._kind, rect = r, layer = c._layer, sub = c._sub or 0, alpha = c._alpha }
            if c._kind == "text" then
              local lines, size, limit = textLines(c)
              local _, color, font = fontOf(c)
              local k = scaleOf(c)
              e.lines, e.size, e.color, e.font, e.limit, e.wrap, e.justifyH, e.justifyV, e.spacing, e.face, e.maxLines = lines, size * k, color, font, limit and limit * k, c._wrap, c._justifyH, c._justifyV, c._spacing and c._spacing * k, c._face, c._maxLines
              e.fixedHeight = c._height and c._height * k
              local widths = {}; for i, line in ipairs(lines) do widths[i] = lineWidth(line, size) * k end; e.widths = widths
            else
              e.color, e.texture, e.coord, e.vertex, e.blend, e.desat, e.gradient = c._color, c._texture ~= nil and tostring(c._texture) or nil, c._coord, c._vertex, c._blend, c._desat, c._gradient
            end
            regions[#regions + 1] = e
          end
        end
      end
    end
    local entry = { id = f._id, name = f._name, ftype = f._ftype, template = f._template, rect = rect(f), clip = clip, alpha = alpha, parent = f._parent and f._parent._id, strata = methods.GetFrameStrata(f),
      bg = f._backdrop and f._bg or nil, edge = f._backdrop and f._edge or nil, barColor = f._barColor, value = f._value, minV = f._minV, maxV = f._maxV, disabled = f._disabled,
      unskinned = (f._template == "UIPanelButtonTemplate" and not rawget(f, "guildedSkinParts")) or (f._template == "InputBoxTemplate" and not rawget(f, "guildedSkinParts")) or nil }
    if f._ftype == "EditBox" then
      local size, color = fontOf(f)
      entry.text, entry.size, entry.color, entry.multi = f._text, size * scaleOf(f), color, f._multi
      if f._multi then local r = rect(f); entry.lines = wrapText(f._text or "", size, r and (r[3] - r[1]) / scaleOf(f) or nil) end
    end
    if #regions > 0 then entry.regions = regions end
    out[#out + 1] = val(entry)
  end
  return "[" .. table.concat(out, ",\n") .. "]"
end
