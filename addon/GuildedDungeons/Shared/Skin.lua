-- Copied from addon/Guilded/Skin.lua by scripts/build-dungeons-addon.mjs. Edit the original, then run npm run dungeons:sync.
-- Guilded's own window look (9.6.10, owner 12 December 2026: "make this look polished, like an addon ten years in
-- development"). Every texture is Guilded's own art in Media/UI (drawn by scripts/ui-skin/build_ui_skin.py from shapes:
-- gold metal, deep navy and blue gems, the colours of the crest), so nothing of the game's art is copied.
--
--   ns.skin.frame(frame, kind, opts)  a window ("window": ornate gold frame with gem corners) or a small box ("panel")
--   ns.skin.button(button)            a panel button (UIPanelButtonTemplate) in navy and gold, three slices
--   ns.skin.closeButton(button)       the round gold close button
--   ns.skin.editBox(box)              an input box (InputBoxTemplate) as a dark recessed field
--   ns.skin.check(box)                a check box (UICheckButtonTemplate) with a gold tick
--   ns.skin.divider(parent, layer)    the gold rule with a blue gem in the middle
--   ns.skin.path(name)                the full path of one of the textures
--
-- Loaded right after Util.lua, so every module can use it. Each helper works on frames that are already made, once per
-- frame, never in combat-sensitive code paths (they only add textures to Guilded's own frames), and every call is
-- guarded: a client (or a test double) without a method simply keeps the game's look for that piece.
local addonName, ns = ...
ns = ns or {}

local skin = {}
ns.skin = skin

local ROOT = "Interface\\AddOns\\" .. tostring(addonName or "Guilded") .. "\\Media\\UI\\"
function skin.path(name) return ROOT .. name end

-- A method call that never errors: its first values, or nil.
local function call(object, method, ...)
  if type(object) ~= "table" then return nil end
  local fn = object[method]
  if type(fn) ~= "function" then return nil end
  local ok, a, b, c, d = pcall(fn, object, ...)
  if ok then return a, b, c, d end
end

local function texture(frame, layer, sublevel, file)
  local t = call(frame, "CreateTexture", nil, layer, nil, sublevel)
  if type(t) ~= "table" or t == frame then return nil end
  if file then call(t, "SetTexture", ROOT .. file) end
  return t
end

local function coords(t, left, right, top, bottom)
  if t then call(t, "SetTexCoord", left, right, top, bottom) end
end

-- Hides a texture of a game template for good: a hidden texture can be shown again by the template's own scripts, a
-- texture with no alpha stays invisible.
local function bury(t)
  if type(t) ~= "table" then return end
  call(t, "SetAlpha", 0)
  call(t, "Hide")
end

-- Every texture region of a frame (the game template's art), except the ones Guilded made.
local function buryRegions(frame, keep)
  local ok, regions = pcall(function() return { frame:GetRegions() } end)
  if not ok then return end
  for _, region in ipairs(regions) do
    if type(region) == "table" and region ~= frame and not (keep and keep[region]) and not rawget(region, "guildedSkin") then
      local kind = call(region, "GetObjectType")
      if kind == "Texture" then bury(region) end
    end
  end
end

-- ---------------------------------------------------------------------
-- Frames: a 9-slice border (256x256 art, 64px corners and edges) over a painted background.
-- ---------------------------------------------------------------------

local FRAME = {
  window = { file = "FrameWindow", corner = 32, inset = 6, vignette = true },
  -- A window made from the game's BasicFrameTemplateWithInset: the same gold frame, smaller, so the template's title and
  -- close button keep their place.
  dialog = { file = "FrameWindow", corner = 28, inset = 5, vignette = true },
  panel = { file = "FramePanel", corner = 26, inset = 5, vignette = false },
}
local Q = 0.25 -- one slice of the art (64 of 256)
local PIECES = {
  -- point, x sign, y sign, texcoords
  { "TOPLEFT", 0, Q, 0, Q }, { "TOPRIGHT", 1 - Q, 1, 0, Q }, { "BOTTOMLEFT", 0, Q, 1 - Q, 1 }, { "BOTTOMRIGHT", 1 - Q, 1, 1 - Q, 1 },
}

local function placeBorder(frame, style, layer)
  local c = style.corner
  local pieces = {}
  local function piece(l, r, t, b)
    local tex = texture(frame, layer or "BORDER", 6, style.file)
    if not tex then return nil end
    tex.guildedSkin = true
    coords(tex, l, r, t, b)
    pieces[#pieces + 1] = tex
    return tex
  end
  local corners = {}
  for _, p in ipairs(PIECES) do
    local tex = piece(p[2], p[3], p[4], p[5])
    if tex then
      call(tex, "SetSize", c, c)
      call(tex, "SetPoint", p[1], frame, p[1], 0, 0)
      corners[p[1]] = tex
    end
  end
  local tl, tr, bl, br = corners.TOPLEFT, corners.TOPRIGHT, corners.BOTTOMLEFT, corners.BOTTOMRIGHT
  if not (tl and tr and bl and br) then return pieces end
  local top = piece(Q, 1 - Q, 0, Q)
  if top then call(top, "SetPoint", "TOPLEFT", tl, "TOPRIGHT", 0, 0); call(top, "SetPoint", "BOTTOMRIGHT", tr, "BOTTOMLEFT", 0, 0) end
  local bottom = piece(Q, 1 - Q, 1 - Q, 1)
  if bottom then call(bottom, "SetPoint", "TOPLEFT", bl, "TOPRIGHT", 0, 0); call(bottom, "SetPoint", "BOTTOMRIGHT", br, "BOTTOMLEFT", 0, 0) end
  local left = piece(0, Q, Q, 1 - Q)
  if left then call(left, "SetPoint", "TOPLEFT", tl, "BOTTOMLEFT", 0, 0); call(left, "SetPoint", "BOTTOMRIGHT", bl, "TOPRIGHT", 0, 0) end
  local right = piece(1 - Q, 1, Q, 1 - Q)
  if right then call(right, "SetPoint", "TOPLEFT", tr, "BOTTOMLEFT", 0, 0); call(right, "SetPoint", "BOTTOMRIGHT", br, "TOPRIGHT", 0, 0) end
  return pieces
end

-- Skins a window or a small box. opts.strip hides the art of a game template (BasicFrameTemplateWithInset and friends),
-- opts.alpha sets how solid the background is, opts.noBackground keeps only the border (a frame drawing its own picture,
-- such as the end-of-duel card). A later SetBackdropColor / SetBackdropBorderColor of the old code keeps its alpha (how
-- see-through the box is) and leaves the colours to the art.
function skin.frame(frame, kind, opts)
  if type(frame) ~= "table" or rawget(frame, "guildedFrameSkin") then return frame end
  opts = opts or {}
  local style = FRAME[kind] or FRAME.panel
  frame.guildedFrameSkin = kind
  if frame.SetBackdrop then pcall(frame.SetBackdrop, frame, nil) end
  if opts.strip then
    buryRegions(frame)
    for _, key in ipairs({ "NineSlice", "Inset", "Bg", "TitleBg", "TopTileStreaks", "PortraitContainer" }) do
      local child = rawget(frame, key)
      if type(child) == "table" then
        if call(child, "GetObjectType") == "Texture" then bury(child) else buryRegions(child); if key == "NineSlice" then call(child, "SetAlpha", 0) end end
      end
    end
    local name = call(frame, "GetName")
    if type(name) == "string" then
      for _, suffix in ipairs({ "Bg", "TitleBg", "InsetBg" }) do bury(_G[name .. suffix]) end
    end
  end
  local title = rawget(frame, "TitleText")
  if opts.strip and type(title) == "table" then
    call(title, "ClearAllPoints"); call(title, "SetPoint", "TOP", frame, "TOP", 0, -11)
  end
  local back
  if opts.noBackground then
    -- The frame draws its own picture over this; a plain dark body shows when the picture is off.
    back = texture(frame, "BACKGROUND", -8)
    if back then
      back.guildedSkin = true
      call(back, "SetColorTexture", 0.035, 0.045, 0.065, 0.97)
      call(back, "SetPoint", "TOPLEFT", frame, "TOPLEFT", style.inset, -style.inset)
      call(back, "SetPoint", "BOTTOMRIGHT", frame, "BOTTOMRIGHT", -style.inset, style.inset)
    end
  else
    back = texture(frame, "BACKGROUND", -8, "Background")
    if back then
      back.guildedSkin = true
      call(back, "SetPoint", "TOPLEFT", frame, "TOPLEFT", style.inset, -style.inset)
      call(back, "SetPoint", "BOTTOMRIGHT", frame, "BOTTOMRIGHT", -style.inset, style.inset)
      if opts.alpha then call(back, "SetAlpha", opts.alpha) end
    end
    if style.vignette then
      local shade = texture(frame, "BACKGROUND", -6, "Vignette")
      if shade then
        shade.guildedSkin = true
        call(shade, "SetPoint", "TOPLEFT", frame, "TOPLEFT", style.inset, -style.inset)
        call(shade, "SetPoint", "BOTTOMRIGHT", frame, "BOTTOMRIGHT", -style.inset, style.inset)
      end
    end
  end
  frame.guildedSkinBack = back
  frame.guildedSkinBorder = placeBorder(frame, style, opts.layer)
  -- The old code's backdrop colour calls: only how see-through it is still means something.
  frame.SetBackdropColor = function(self, _, _, _, a) if back and type(a) == "number" then call(back, "SetAlpha", math.max(0.6, a)) end end
  frame.SetBackdropBorderColor = function() end
  if opts.close ~= false then
    local close = rawget(frame, "CloseButton") or (type(call(frame, "GetName")) == "string" and _G[call(frame, "GetName") .. "CloseButton"])
    if type(close) == "table" then
      skin.closeButton(close)
      if opts.strip then call(close, "ClearAllPoints"); call(close, "SetPoint", "TOPRIGHT", frame, "TOPRIGHT", -5, -5) end
    end
  end
  return frame
end

-- ---------------------------------------------------------------------
-- Buttons: Button.tga holds four 256x32 rows (normal, pushed, disabled, highlight); a button draws three slices of the
-- row for its state, so the rounded ends keep their shape at any width.
-- ---------------------------------------------------------------------

local ROW = { normal = 0, pushed = 1, disabled = 2, highlight = 3 }
local CAP = 24 / 256 -- the end caps of the art

local function slices(button, layer)
  local left = texture(button, layer, layer == "HIGHLIGHT" and 0 or -7, "Button")
  local middle = texture(button, layer, layer == "HIGHLIGHT" and 0 or -7, "Button")
  local right = texture(button, layer, layer == "HIGHLIGHT" and 0 or -7, "Button")
  if not (left and middle and right) then return nil end
  for _, t in ipairs({ left, middle, right }) do t.guildedSkin = true end
  call(left, "SetPoint", "TOPLEFT", button, "TOPLEFT", 0, 0); call(left, "SetPoint", "BOTTOMLEFT", button, "BOTTOMLEFT", 0, 0)
  call(right, "SetPoint", "TOPRIGHT", button, "TOPRIGHT", 0, 0); call(right, "SetPoint", "BOTTOMRIGHT", button, "BOTTOMRIGHT", 0, 0)
  call(middle, "SetPoint", "TOPLEFT", left, "TOPRIGHT", 0, 0); call(middle, "SetPoint", "BOTTOMRIGHT", right, "BOTTOMLEFT", 0, 0)
  return { left, middle, right }
end

local function showRow(parts, row)
  if not parts then return end
  local top, bottom = row / 4, (row + 1) / 4
  coords(parts[1], 0, CAP, top, bottom)
  coords(parts[2], CAP, 1 - CAP, top, bottom)
  coords(parts[3], 1 - CAP, 1, top, bottom)
end

local function capWidth(button)
  local h = call(button, "GetHeight")
  if type(h) ~= "number" or h <= 0 then h = 22 end
  -- The cap is 24x32 in the art: same proportions at the button's height, never more than half the button.
  local w = call(button, "GetWidth")
  local cap = math.floor(h * 0.75 + 0.5)
  if type(w) == "number" and w > 0 and cap * 2 > w then cap = math.floor(w / 2) end
  return cap
end

local function sizeCaps(button)
  local cap = capWidth(button)
  for _, parts in ipairs({ button.guildedSkinParts, button.guildedSkinGlow }) do
    if parts then call(parts[1], "SetWidth", cap); call(parts[3], "SetWidth", cap) end
  end
end

local function hook(frame, script, fn)
  if type(frame) ~= "table" then return end
  if frame.HookScript then
    local ok = pcall(frame.HookScript, frame, script, fn)
    if ok then return end
  end
end

function skin.refreshButton(button)
  local parts = type(button) == "table" and rawget(button, "guildedSkinParts")
  if not parts then return end
  local enabled = call(button, "IsEnabled")
  local state = "normal"
  if enabled == false then state = "disabled"
  elseif call(button, "GetButtonState") == "PUSHED" then state = "pushed" end
  showRow(parts, ROW[state])
end

-- One of a row of choices (a role, a time, a filter) is marked with the game's LockHighlight. On navy that glow alone hardly
-- shows, so the chosen button is lit like the open tab: a gold wash inside its rim and white text.
local function light(button, on)
  local wash = rawget(button, "guildedSkinWash")
  if on and not wash then
    wash = skin.navTexture(button, "tab", false, "BORDER")
    if wash then
      call(wash, "SetPoint", "TOPLEFT", button, "TOPLEFT", 4, -3); call(wash, "SetPoint", "BOTTOMRIGHT", button, "BOTTOMRIGHT", -4, 3)
      button.guildedSkinWash = wash
    end
  end
  if wash then call(wash, on and "Show" or "Hide") end
  -- The added glow on top of the wash would drown the white text.
  for _, t in ipairs(wash and rawget(button, "guildedSkinGlow") or {}) do call(t, "SetAlpha", on and 0.2 or 1) end
  local font = on and GameFontHighlight or GameFontNormal
  if font then call(button, "SetNormalFontObject", font) end
end
local function lightWhenLocked(button)
  local lock, unlock = button.LockHighlight, button.UnlockHighlight
  if type(lock) ~= "function" or type(unlock) ~= "function" then return end
  button.LockHighlight = function(self, ...) lock(self, ...); light(self, true) end
  button.UnlockHighlight = function(self, ...) unlock(self, ...); light(self, false) end
end

function skin.button(button)
  if type(button) ~= "table" or rawget(button, "guildedSkinParts") or rawget(button, "guildedSkin") then return button end
  -- The template's art: the three Left/Middle/Right pieces (older clients), the state textures (newer ones).
  for _, key in ipairs({ "Left", "Middle", "Right", "LeftDisabled", "MiddleDisabled", "RightDisabled" }) do bury(rawget(button, key)) end
  local name = call(button, "GetName")
  if type(name) == "string" then for _, key in ipairs({ "Left", "Middle", "Right" }) do bury(_G[name .. key]) end end
  for _, getter in ipairs({ "GetNormalTexture", "GetPushedTexture", "GetDisabledTexture", "GetHighlightTexture" }) do
    local t = call(button, getter)
    if t ~= button then bury(t) end
  end
  local parts = slices(button, "BACKGROUND")
  if not parts then return button end
  button.guildedSkinParts = parts
  local glow = slices(button, "HIGHLIGHT")
  if glow then
    button.guildedSkinGlow = glow
    showRow(glow, ROW.highlight)
    for _, t in ipairs(glow) do call(t, "SetBlendMode", "ADD") end
  end
  sizeCaps(button)
  skin.refreshButton(button)
  hook(button, "OnMouseDown", function(self) if call(self, "IsEnabled") ~= false then showRow(self.guildedSkinParts, ROW.pushed) end end)
  hook(button, "OnMouseUp", function(self) skin.refreshButton(self) end)
  hook(button, "OnEnable", function(self) skin.refreshButton(self) end)
  hook(button, "OnDisable", function(self) skin.refreshButton(self) end)
  hook(button, "OnShow", function(self) skin.refreshButton(self) end)
  hook(button, "OnSizeChanged", function(self) sizeCaps(self) end)
  -- Gold text on navy; the game's grey for a button that cannot be clicked.
  if GameFontNormal then call(button, "SetNormalFontObject", GameFontNormal) end
  if GameFontHighlight then call(button, "SetHighlightFontObject", GameFontHighlight) end
  if GameFontDisable then call(button, "SetDisabledFontObject", GameFontDisable) end
  lightWhenLocked(button)
  return button
end

-- ---------------------------------------------------------------------
-- Close button, input box, check box, divider.
-- ---------------------------------------------------------------------

local function stateTexture(button, setter, getter, file, left, right, top, bottom, blend)
  call(button, setter, ROOT .. file)
  local t = call(button, getter)
  if type(t) == "table" and t ~= button then
    t.guildedSkin = true
    coords(t, left, right, top, bottom)
    if blend then call(t, "SetBlendMode", blend) end
    call(t, "SetAlpha", 1)
    call(t, "ClearAllPoints"); call(t, "SetAllPoints", button)
  end
end

function skin.closeButton(button)
  if type(button) ~= "table" or rawget(button, "guildedSkinClose") then return button end
  button.guildedSkinClose = true
  buryRegions(button)
  stateTexture(button, "SetNormalTexture", "GetNormalTexture", "Close", 0, 0.25, 0, 1)
  stateTexture(button, "SetPushedTexture", "GetPushedTexture", "Close", 0.25, 0.5, 0, 1)
  stateTexture(button, "SetHighlightTexture", "GetHighlightTexture", "Close", 0.5, 0.75, 0, 1, "ADD")
  stateTexture(button, "SetDisabledTexture", "GetDisabledTexture", "Close", 0.75, 1, 0, 1)
  call(button, "SetSize", 26, 26)
  return button
end

function skin.editBox(box)
  if type(box) ~= "table" or rawget(box, "guildedSkinParts") then return box end
  for _, key in ipairs({ "Left", "Middle", "Right" }) do bury(rawget(box, key)) end
  local name = call(box, "GetName")
  if type(name) == "string" then for _, key in ipairs({ "Left", "Middle", "Right", "Mid" }) do bury(_G[name .. key]) end end
  buryRegions(box)
  local left = texture(box, "BACKGROUND", -7, "Input")
  local middle = texture(box, "BACKGROUND", -7, "Input")
  local right = texture(box, "BACKGROUND", -7, "Input")
  if not (left and middle and right) then return box end
  for _, t in ipairs({ left, middle, right }) do t.guildedSkin = true end
  -- The template's text starts a little right of the box's edge: the field reaches out to the left like the game's.
  call(left, "SetPoint", "TOPLEFT", box, "TOPLEFT", -6, 3); call(left, "SetPoint", "BOTTOMLEFT", box, "BOTTOMLEFT", -6, -3); call(left, "SetWidth", 12)
  call(right, "SetPoint", "TOPRIGHT", box, "TOPRIGHT", 2, 3); call(right, "SetPoint", "BOTTOMRIGHT", box, "BOTTOMRIGHT", 2, -3); call(right, "SetWidth", 12)
  call(middle, "SetPoint", "TOPLEFT", left, "TOPRIGHT", 0, 0); call(middle, "SetPoint", "BOTTOMRIGHT", right, "BOTTOMLEFT", 0, 0)
  coords(left, 0, 16 / 256, 0, 1); coords(middle, 16 / 256, 240 / 256, 0, 1); coords(right, 240 / 256, 1, 0, 1)
  box.guildedSkinParts = { left, middle, right }
  return box
end

function skin.check(box)
  if type(box) ~= "table" or rawget(box, "guildedSkinCheck") then return box end
  box.guildedSkinCheck = true
  stateTexture(box, "SetNormalTexture", "GetNormalTexture", "Check", 0, 0.25, 0, 1)
  stateTexture(box, "SetPushedTexture", "GetPushedTexture", "Check", 0, 0.25, 0, 1)
  stateTexture(box, "SetHighlightTexture", "GetHighlightTexture", "Check", 0.25, 0.5, 0, 1, "ADD")
  stateTexture(box, "SetCheckedTexture", "GetCheckedTexture", "Check", 0.5, 0.75, 0, 1)
  stateTexture(box, "SetDisabledCheckedTexture", "GetDisabledCheckedTexture", "Check", 0.75, 1, 0, 1)
  return box
end

-- The gold rule with a gem in the middle (512x32 art). Anchor it yourself; it is 16 tall by default.
function skin.divider(parent, layer)
  local t = texture(parent, layer or "ARTWORK", 1, "Divider")
  if not t then return nil end
  t.guildedSkin = true
  call(t, "SetHeight", 16)
  return t
end

-- A thin vertical gold rule that fades at both ends (16x256 art).
function skin.dividerV(parent, layer)
  local t = texture(parent, layer or "ARTWORK", 1, "DividerV")
  if not t then return nil end
  t.guildedSkin = true
  call(t, "SetWidth", 8)
  return t
end

-- Navigation rows of the main window (Nav.tga: side active, side hover, tab active, tab hover).
function skin.navTexture(parent, kind, hover, layer)
  local t = texture(parent, layer or "BORDER", 0, "Nav")
  if not t then return nil end
  t.guildedSkin = true
  local row = (kind == "side" and 0 or 2) + (hover and 1 or 0)
  coords(t, 0, 1, row / 4, (row + 1) / 4)
  return t
end

-- The ribbon behind the window's title (TitlePlate.tga, 256x64).
function skin.titlePlate(parent, layer)
  local t = texture(parent, layer or "BORDER", 2, "TitlePlate")
  if t then t.guildedSkin = true end
  return t
end

function skin.sidebar(parent, layer)
  local t = texture(parent, layer or "BACKGROUND", -5, "Sidebar")
  if t then t.guildedSkin = true end
  return t
end

-- ---------------------------------------------------------------------
-- Scroll bars (Scroll.tga, 128x128): round gold arrows, a navy thumb with a gem, a dark groove.
-- ---------------------------------------------------------------------

-- A game scroll arrow (UIPanelScrollUpButtonTemplate / UIPanelScrollDownButtonTemplate). dir is "up" or "down".
function skin.scrollArrow(button, dir)
  if type(button) ~= "table" or rawget(button, "guildedSkinArrow") then return button end
  button.guildedSkinArrow = true
  local top, bottom = 0, 0.25
  if dir == "down" then top, bottom = 0.25, 0.5 end
  buryRegions(button)
  stateTexture(button, "SetNormalTexture", "GetNormalTexture", "Scroll", 0, 0.25, top, bottom)
  stateTexture(button, "SetPushedTexture", "GetPushedTexture", "Scroll", 0.25, 0.5, top, bottom)
  stateTexture(button, "SetDisabledTexture", "GetDisabledTexture", "Scroll", 0.5, 0.75, top, bottom)
  stateTexture(button, "SetHighlightTexture", "GetHighlightTexture", "Scroll", 0.75, 1, 0, 0.25, "ADD")
  return button
end

-- A scroll frame made from UIPanelScrollFrameTemplate (or its scroll bar itself): skins the arrows and the thumb and
-- lays a groove behind the bar. The template's own track art is hidden.
function skin.scrollBar(target)
  if type(target) ~= "table" then return target end
  local bar = rawget(target, "ScrollBar")
  local name = call(target, "GetName")
  if type(bar) ~= "table" and type(name) == "string" then bar = _G[name .. "ScrollBar"] end
  if type(bar) ~= "table" then
    if call(target, "GetObjectType") == "Slider" then bar = target else return target end
  end
  if rawget(bar, "guildedSkinBar") then return target end
  bar.guildedSkinBar = true
  local barName = call(bar, "GetName")
  local up = rawget(bar, "ScrollUpButton") or (type(barName) == "string" and _G[barName .. "ScrollUpButton"]) or nil
  local down = rawget(bar, "ScrollDownButton") or (type(barName) == "string" and _G[barName .. "ScrollDownButton"]) or nil
  local thumb = call(bar, "GetThumbTexture")
  local keep = {}
  if type(thumb) == "table" then keep[thumb] = true end
  buryRegions(bar, keep)
  -- Retail-style templates keep their track in named children.
  for _, key in ipairs({ "Background", "Track", "Top", "Middle", "Bottom" }) do
    local part = rawget(bar, key)
    if type(part) == "table" and call(part, "GetObjectType") == "Texture" then bury(part) end
  end
  if up then skin.scrollArrow(up, "up") end
  if down then skin.scrollArrow(down, "down") end
  if type(thumb) == "table" then
    call(bar, "SetThumbTexture", ROOT .. "Scroll")
    thumb = call(bar, "GetThumbTexture") or thumb
    thumb.guildedSkin = true
    coords(thumb, 0, 0.25, 0.5, 1)
    call(thumb, "SetAlpha", 1)
    call(thumb, "SetSize", 16, 30)
  end
  -- The groove in three slices (12 px rounded caps, a stretched middle), so a tall bar keeps round ends.
  local gTop = texture(bar, "BACKGROUND", -6, "Scroll")
  local gMid = texture(bar, "BACKGROUND", -6, "Scroll")
  local gBot = texture(bar, "BACKGROUND", -6, "Scroll")
  if gTop and gMid and gBot then
    for _, t in ipairs({ gTop, gMid, gBot }) do t.guildedSkin = true; call(t, "SetWidth", 16) end
    coords(gTop, 0.25, 0.5, 64 / 128, 70 / 128); call(gTop, "SetHeight", 6)
    coords(gMid, 0.25, 0.5, 70 / 128, 122 / 128)
    coords(gBot, 0.25, 0.5, 122 / 128, 1); call(gBot, "SetHeight", 6)
    if up then call(gTop, "SetPoint", "TOP", up, "BOTTOM", 0, 2) else call(gTop, "SetPoint", "TOP", bar, "TOP", 0, 0) end
    if down then call(gBot, "SetPoint", "BOTTOM", down, "TOP", 0, -2) else call(gBot, "SetPoint", "BOTTOM", bar, "BOTTOM", 0, 0) end
    call(gMid, "SetPoint", "TOP", gTop, "BOTTOM", 0, 0); call(gMid, "SetPoint", "BOTTOM", gBot, "TOP", 0, 0)
  end
  return target
end

-- Same helper as Util.lua's (a module loaded on its own, without Util, still finds it).
function ns.skinned(kind, frame, ...)
  if type(frame) == "table" and type(skin[kind]) == "function" then pcall(skin[kind], frame, ...) end
  return frame
end
