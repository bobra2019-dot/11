---@diagnostic disable: undefined-global, param-type-mismatch, inject-field
-- ============================================================================
-- coach.lua — «Тренер» для Umbrella Dota 2 (UC.Zone API v2, Lua 5.4)
--
-- Что делает (только читает состояние игры и рисует подсказки, приказов не отдаёт):
--   1. Определяет, на каком герое ты играешь (Heroes.GetLocal).
--   2. Ты выбираешь роль в меню — по ней считается билд по умолчанию.
--   3. Свой билд: база для ~26 популярных героев + универсальный шаблон по роли.
--   4. Анализирует героев и закупы противников → предлагает контр-предметы
--      (BKB против магии, Silver Edge против пассивок, MKB против уклонения,
--       Linken's против одиночного контроля, Spirit Vessel против хилинга и т.д.)
--   5. Пишет тайминги патча 7.42: банти, силовые, висдом-шрайны, лотусы,
--      Рошан, Торментор, нейтральные предметы, смена дня/ночи.
--   6. Пишет, что лучше сейчас делать: ФАРМИТЬ / ПУШИТЬ / ИСКАТЬ ФРАГ /
--      ОТСТУПИТЬ / ЖДАТЬ РЕСПАВН — с причиной.
--
-- Установка: положи файл в %cheat_dir%/scripts/coach.lua
-- ============================================================================
local coach = {}

--#region Данные: роли, билды, классификация противников
local ROLE_NAMES = { "Керри", "Мид", "Оффлейн", "Саппорт" }

-- Ориентир «нормального» нетворса по роли (золото в минуту × минуты игры).
local ROLE_GPM = { 420, 400, 350, 260 }

-- Стартовые/базовые шаблоны, если для героя нет своего билда.
local ROLE_BUILD = {
    [1] = { "Wraith Band", "Power Treads", "Black King Bar", "Satanic" },              -- Керри
    [2] = { "Null Talisman", "Power Treads", "Black King Bar", "Scythe of Vyse" },      -- Мид
    [3] = { "Bracer", "Phase Boots", "Blade Mail", "Black King Bar", "Shiva's Guard" },-- Оффлейн
    [4] = { "Magic Wand", "Tranquil Boots", "Glimmer Cape", "Force Staff" },           -- Саппорт
}

-- Билды по героям (порядок покупки, от раннего к позднему).
local BUILDS = {
    npc_dota_hero_phantom_assassin  = { "Wraith Band", "Power Treads", "Desolator", "Black King Bar", "Satanic" },
    npc_dota_hero_juggernaut        = { "Phase Boots", "Maelstrom", "Manta Style", "Satanic" },
    npc_dota_hero_anti_mage         = { "Battle Fury", "Power Treads", "Manta Style", "Abyssal Blade" },
    npc_dota_hero_phantom_lancer    = { "Power Treads", "Diffusal Blade", "Manta Style", "Butterfly" },
    npc_dota_hero_spectre           = { "Power Treads", "Radiance", "Manta Style", "Heart of Tarrasque" },
    npc_dota_hero_sniper            = { "Wraith Band", "Power Treads", "Dragon Lance", "Hurricane Pike", "Black King Bar" },
    npc_dota_hero_drow_ranger       = { "Power Treads", "Dragon Lance", "Hurricane Pike", "Butterfly" },
    npc_dota_hero_sven              = { "Power Treads", "Mask of Madness", "Blink Dagger", "Black King Bar" },
    npc_dota_hero_ursa              = { "Phase Boots", "Blink Dagger", "Black King Bar", "Abyssal Blade" },
    npc_dota_hero_lina              = { "Phase Boots", "Eul's Scepter", "Black King Bar", "Daedalus" },
    npc_dota_hero_queen_of_pain     = { "Power Treads", "Eul's Scepter", "Black King Bar", "Scythe of Vyse" },
    npc_dota_hero_storm_spirit      = { "Power Treads", "Orchid Malevolence", "Black King Bar", "Scythe of Vyse" },
    npc_dota_hero_nevermore         = { "Power Treads", "Blink Dagger", "Black King Bar", "Daedalus" },
    npc_dota_hero_invoker           = { "Power Treads", "Blink Dagger", "Black King Bar", "Scythe of Vyse" },
    npc_dota_hero_windranger        = { "Phase Boots", "Maelstrom", "Hurricane Pike", "Black King Bar" },
    npc_dota_hero_pudge             = { "Phase Boots", "Blink Dagger", "Aghanim's Scepter", "Blade Mail" },
    npc_dota_hero_axe               = { "Blink Dagger", "Phase Boots", "Blade Mail", "Black King Bar", "Shiva's Guard" },
    npc_dota_hero_mars              = { "Power Treads", "Blink Dagger", "Black King Bar", "Shiva's Guard" },
    npc_dota_hero_tidehunter        = { "Phase Boots", "Blink Dagger", "Shiva's Guard", "Black King Bar" },
    npc_dota_hero_centaur_warrunner = { "Phase Boots", "Blink Dagger", "Blade Mail", "Heart of Tarrasque" },
    npc_dota_hero_crystal_maiden    = { "Tranquil Boots", "Glimmer Cape", "Force Staff", "Aghanim's Scepter" },
    npc_dota_hero_lion              = { "Tranquil Boots", "Blink Dagger", "Glimmer Cape", "Aghanim's Scepter" },
    npc_dota_hero_witch_doctor      = { "Tranquil Boots", "Glimmer Cape", "Aether Lens", "Aghanim's Scepter" },
    npc_dota_hero_oracle            = { "Tranquil Boots", "Glimmer Cape", "Force Staff", "Aether Lens" },
    npc_dota_hero_dazzle            = { "Tranquil Boots", "Glimmer Cape", "Force Staff", "Guardian Greaves" },
    npc_dota_hero_rubick            = { "Tranquil Boots", "Blink Dagger", "Glimmer Cape", "Aghanim's Scepter" },
}

-- Категории противников (по короткому имени героя без npc_dota_hero_).
local CAT = {
    magic = { -- много магии/контроля → BKB / Glimmer
        lina = true, lion = true, zeus = true, crystal_maiden = true, pugna = true,
        skywrath_mage = true, invoker = true, puck = true, queen_of_pain = true,
        storm_spirit = true, sand_king = true, leshrac = true, necrophos = true,
        grimstroke = true, hoodwink = true, techies = true, tinker = true,
        shadow_shaman = true, rubick = true, dark_willow = true, venomancer = true,
        death_prophet = true, ogre_magi = true, winter_wyvern = true,
    },
    lock = { -- одиночный контроль → Linken's Sphere
        lion = true, vengeful_spirit = true, bane = true, shadow_shaman = true,
        puck = true, mirana = true, spirit_breaker = true, disruptor = true,
        shadow_demon = true, outworld_destroyer = true,
    },
    passive = { -- ломаемые пассивки → Silver Edge
        phantom_assassin = true, bristleback = true, spectre = true, tidehunter = true,
        centaur_warrunner = true, riki = true, broodmother = true, huskar = true,
        life_stealer = true, troll_warlord = true, ursa = true, slardar = true,
    },
    evasion = { -- уклонение → Monkey King Bar
        phantom_assassin = true, riki = true, windranger = true, brewmaster = true,
    },
    invis = { -- невидимость → Dust / Sentry
        riki = true, bounty_hunter = true, nyx_assassin = true, clinkz = true,
        mirana = true, weaver = true, templar_assassin = true,
    },
    heal = { -- хилинг → Spirit Vessel
        dazzle = true, oracle = true, necrophos = true, warlock = true, io = true,
        omniknight = true, huskar = true, abaddon = true, witch_doctor = true,
        chen = true, enchantress = true,
    },
    illusion = { -- иллюзии/самми → молния
        phantom_lancer = true, naga_siren = true, chaos_knight = true, meepo = true,
        spectre = true, broodmother = true, nature_prophet = true, lycan = true,
    },
    phys = { -- сильный физ. урон → Blade Mail (танковым ролям)
        sniper = true, drow_ranger = true, templar_assassin = true, sven = true,
        troll_warlord = true, ursa = true, juggernaut = true, life_stealer = true,
        razor = true, dragon_knight = true, phantom_assassin = true,
    },
}

-- «Ключевые» закупы противников (ключи — нормализованные внутренние имена предметов).
local KEY_ITEMS = {
    blink = true, blackkingbar = true, satanic = true, scytheofvyse = true,
    butterfly = true, linkenssphere = true, shivasguard = true, assaultcuirass = true,
    desolator = true, silveredge = true, forcestaff = true, glimmercape = true,
    blademail = true, spiritvessel = true, diffusalblade = true, monkeykingbar = true,
    manta = true, greatercrit = true, heart = true, bootsoftravel = true,
    radiance = true, mjollnir = true, bloodstone = true, etherealblade = true,
    lotusorb = true, hurricanepike = true, abyssalblade = true, divinerapier = true,
    octarinecore = true, kayaandsange = true, gleipnir = true, battlefury = true,
}
--#endregion

--#region Утилиты
-- "item_black_king_bar" / "Black King Bar" → "blackkingbar"
local function norm(s)
    s = tostring(s):lower():gsub("^item_", "")
    return (s:gsub("[^%w]", ""))
end

-- Отображаемое имя предмета → ключ инвентаря (когда внутреннее имя отличается).
local ITEM_ALIAS = {
    blinkdagger = "blink",
    heartoftarrasque = "heart",
    dustofappearance = "dust",
    sentryward = "wardsentry",
    orchidmalevolence = "orchid",
    daedalus = "greatercrit",
    mantastyle = "manta",
}

local function owned_check(owned, display_name)
    local n = norm(display_name)
    return owned[n] or owned[ITEM_ALIAS[n]] or false
end

local function pretty_item(name)
    local s = tostring(name):gsub("^item_", ""):gsub("_", " ")
    return (s:gsub("(%a)([%w']*)", function(a, b) return a:upper() .. b end))
end

local function short_hero(unit_name)
    return (tostring(unit_name):gsub("npc_dota_hero_", ""))
end

local function pretty_hero(unit_name)
    local s = short_hero(unit_name):gsub("_", " ")
    return (s:gsub("(%a)([%w']*)", function(a, b) return a:upper() .. b end))
end

local function mmss(sec)
    if sec < 0 then sec = 0 end
    return string.format("%d:%02d", math.floor(sec / 60), math.floor(sec % 60))
end

local function next_periodic(t, start, period)
    if t < start then return start end
    return start + (math.floor((t - start) / period) + 1) * period
end

local function get_items(npc)
    local set = {}
    for i = 0, 20 do
        local it = NPC.GetItemByIndex(npc, i)
        if it then set[norm(Ability.GetName(it))] = true end
    end
    return set
end

local function get_item_list(npc)
    local list = {}
    for i = 0, 20 do
        local it = NPC.GetItemByIndex(npc, i)
        if it then list[#list + 1] = Ability.GetName(it) end
    end
    return list
end

local function has_offensive_spell(me, mana)
    for i = 0, 25 do
        local ab = NPC.GetAbilityByIndex(me, i)
        if ab and Ability.GetLevel(ab) > 0 and not Ability.IsPassive(ab)
            and Ability.IsCastable(ab, mana) and Ability.GetCooldown(ab) <= 0.05 then
            return true
        end
    end
    return false
end
--#endregion

--#region UI
local tab = Menu.Create("General", "Main", "Coach", "Тренер")
tab:Icon("\u{f0eb}") -- лампочка
local g = tab:Create("Настройки")

local ui = {}
ui.enable       = g:Switch("Включить", true, "\u{f0eb}")
ui.role         = g:Combo("Роль", ROLE_NAMES, 0)
ui.show_build   = g:Switch("Билд и контр-закупы", true, "\u{f1b3}")
ui.show_timings = g:Switch("Тайминги", true, "\u{f017}")
ui.show_advice  = g:Switch("Что делать сейчас", true, "\u{f071}")
ui.show_enemy   = g:Switch("Закупы противников", true, "\u{f05e}")
ui.notify       = g:Switch("Уведомления об объективах", false, "\u{f0f3}")
ui.panel_y      = g:Slider("Сдвиг панели (Y)", 0, 500, 60)
ui.hero_label   = g:Label("Герой: —")

-- сохраняем/загружаем роль
do
    local ok, saved = pcall(Config.ReadInt, "coach", "role", 0)
    if ok and type(saved) == "number" and saved >= 0 and saved <= 3 then
        ui.role:Set(saved)
    end
    ui.role:SetCallback(function()
        pcall(Config.WriteInt, "coach", "role", ui.role:Get())
    end)
end
--#endregion

--#region Состояние
local font = Render.LoadFont("Arial", Enum.FontCreate.FONTFLAG_ANTIALIAS, 500)

local COL = {
    gold   = Color(255, 200, 80, 255),
    white  = Color(235, 235, 235, 255),
    gray   = Color(175, 175, 175, 255),
    red    = Color(255, 95, 95, 255),
    orange = Color(255, 170, 60, 255),
    green  = Color(120, 230, 120, 255),
    cyan   = Color(130, 205, 255, 255),
    bg     = Color(12, 12, 18, 205),
}

local state = {
    last_think = -1000,
    last_clock = -1,
    notified = {},
    header = nil,
    head = nil, head_col = COL.white,
    reasons = {},       -- { {t=..., c=...} }
    build_lines = {},   -- { {t=..., c=...} }
    timings = {},       -- { {label=..., at=...} }
    enemy_lines = {},
    stats = nil,
}
local displayed_hero = nil
local displayed_role = nil
--#endregion

--#region Расчёт: тайминги (патч 7.42)
local function calc_timings(t)
    local ev = {}
    local function add(label, at) ev[#ev + 1] = { label = label, at = at } end

    add("Банти-руны", next_periodic(t, 0, 240))
    if t < 120 then add("Водяная руна", 120)
    elseif t < 240 then add("Водяная руна", 240) end
    add("Силовая руна", next_periodic(t, 360, 120))
    add("Висдом-шрайн (XP)", next_periodic(t, 420, 420))
    add("Лотус в пуле", next_periodic(t, 180, 180))
    add("Смена дня/ночи", next_periodic(t, 300, 300))

    if t < 900 then add("Торментор (первый)", 900) end
    if t < 480 then add("Рошан: спавн (окно 8:00–11:00)", 480) end
    if t < 900 then add("Нейтралки T2", 900)
    elseif t < 1800 then add("Нейтралки T3", 1800)
    elseif t < 3000 then add("Нейтралки T4", 3000) end

    table.sort(ev, function(a, b) return a.at < b.at end)

    local out = {}
    for i = 1, math.min(5, #ev) do out[#out + 1] = ev[i] end

    -- примечания без обратного отсчёта (сперва панели)
    if t >= 900 then
        table.insert(out, 1, { label = "Торментор: +10 мин после убийства", at = nil })
    end
    if t >= 660 then
        table.insert(out, 1, { label = "Рошан: респавн 8–11 мин после килла", at = nil })
    elseif t >= 480 then
        table.insert(out, 1, { label = "Рошан: окно спавна 8:00–11:00", at = nil })
    end
    return out
end

local function check_notifications(t)
    if not ui.notify:Get() then return end
    local alerts = {
        { at = 480, text = "Рошан: окно спавна (8–11 мин)" },
        { at = 900, text = "Торментор появился!" },
        { at = 1800, text = "Нейтралки T3 доступны" },
    }
    for _, a in ipairs(alerts) do
        if t >= a.at and t < a.at + 2.0 and not state.notified[a.text] then
            state.notified[a.text] = true
            Render.CenteredNotification(a.text, 3)
        end
    end
end
--#endregion

--#region Расчёт: билд + контр-закупы
local function build_lines(me, owned, role, enemies)
    local lines = {}
    local unit = NPC.GetUnitName(me)
    local list = BUILDS[unit] or ROLE_BUILD[role] or ROLE_BUILD[1]
    local shown = 0
    for _, item in ipairs(list) do
        if shown >= 3 then break end
        if not owned_check(owned, item) then
            lines[#lines + 1] = { t = "→ " .. item, c = COL.white }
            shown = shown + 1
        end
    end
    if shown == 0 then
        lines[#lines + 1] = { t = "→ базовый набор собран, дальше по ситуации", c = COL.green }
    end

    -- контр-предметы по живым противникам
    local alive_enemies = {}
    for _, e in ipairs(enemies) do if e.alive then alive_enemies[#alive_enemies + 1] = e end end

    local function cat_count(cat)
        local n, names = 0, {}
        for _, e in ipairs(alive_enemies) do
            if CAT[cat][e.short] then
                n = n + 1
                if #names < 2 then names[#names + 1] = e.short end
            end
        end
        return n, table.concat(names, ", ")
    end

    local is_core = role ~= 4
    local counters = {}
    local function suggest(item, reason)
        if #counters >= 3 then return end
        if owned_check(owned, item) then return end
        for _, c in ipairs(counters) do if c.item == item then return end end
        counters[#counters + 1] = { item = item, reason = reason }
    end

    local n, names
    n, names = cat_count("magic")
    if n >= 2 then
        if is_core then suggest("Black King Bar", ("много магии: %s"):format(names))
        else suggest("Glimmer Cape", ("много магии: %s"):format(names)) end
    end
    n, names = cat_count("passive")
    if n >= 1 and is_core then suggest("Silver Edge", ("ломать пассивки: %s"):format(names)) end
    n, names = cat_count("evasion")
    if n >= 1 then suggest("Monkey King Bar", ("уклонение: %s"):format(names)) end
    n, names = cat_count("invis")
    if n >= 1 then
        if role == 4 then suggest("Sentry Ward", ("невидимость: %s"):format(names))
        else suggest("Dust of Appearance", ("невидимость: %s"):format(names)) end
    end
    n, names = cat_count("heal")
    if n >= 1 and role ~= 1 then suggest("Spirit Vessel", ("хилинг: %s"):format(names)) end
    n, names = cat_count("lock")
    if n >= 2 and is_core then suggest("Linken's Sphere", ("одиночный контроль: %s"):format(names)) end
    n, names = cat_count("illusion")
    if n >= 2 then suggest("Maelstrom", ("иллюзии/самми: %s"):format(names)) end
    n, names = cat_count("phys")
    if n >= 2 and not is_core then suggest("Blade Mail", ("физ. урон: %s"):format(names)) end
    for _, e in ipairs(alive_enemies) do
        if e.short == "medusa" then suggest("Diffusal Blade", "Medusa: Mana Shield") end
    end

    if #counters > 0 then
        lines[#lines + 1] = { t = "Контр-закуп:", c = COL.gold, gap = 4 }
        for _, c in ipairs(counters) do
            lines[#lines + 1] = { t = ("× %s — %s"):format(c.item, c.reason), c = COL.orange }
        end
    end

    -- что уже купили враги (ключевое)
    local key_seen = {}
    for _, e in ipairs(enemies) do
        for _, it in ipairs(e.items) do
            local nk = norm(it)
            if KEY_ITEMS[nk] then key_seen[nk] = pretty_item(it) end
        end
    end
    local keys = {}
    for _, v in pairs(key_seen) do keys[#keys + 1] = v end
    table.sort(keys)
    if #keys > 0 then
        lines[#lines + 1] = { t = "У врагов уже есть: " .. table.concat(keys, ", "), c = COL.gray, gap = 4 }
    end

    return lines
end
--#endregion

--#region Расчёт: главный совет «что делать»
local function compute_advice(me, clock, role, enemies, my_player)
    local res = { reasons = {} }
    local alive = Entity.IsAlive(me)
    res.dead = not alive

    local hp = Entity.GetHealth(me)
    local max_hp = Entity.GetMaxHealth(me)
    local hp_pct = max_hp > 0 and hp / max_hp or 1
    local mana = NPC.GetMana(me)
    local my_lvl = NPC.GetCurrentLevel(me)
    local my_pos = Entity.GetAbsOrigin(me)
    local my_team = Entity.GetTeamNum(me)
    local tdata = my_player and Player.GetTeamData(my_player) or nil
    local tstats = my_player and Player.GetTeamPlayer(my_player) or nil

    -- счётчики по командам (себя не считаем)
    local dead_enemies, dead_teammates = 0, 0
    for _, h in pairs(Heroes.GetAll()) do
        if h and h ~= me and not NPC.IsIllusion(h) and Entity.IsNPC(h) and not Entity.IsAlive(h) then
            if Entity.GetTeamNum(h) == my_team then dead_teammates = dead_teammates + 1
            else dead_enemies = dead_enemies + 1 end
        end
    end

    local function fill_stats()
        if tdata and tstats then
            local extra = ""
            if not alive then
                extra = ""
            else
                extra = (" | Золото %d"):format((tstats.reliable_gold or 0) + (tstats.unreliable_gold or 0))
            end
            res.stats = ("K/D/A %d/%d/%d | NW %d | LH/DN %d/%d | Lvl %d%s"):format(
                tdata.kills or 0, tdata.deaths or 0, tdata.assists or 0,
                tstats.networth or 0, tstats.lasthit_count or 0, tstats.deny_count or 0,
                my_lvl, extra)
        end
    end

    -- смерть
    if not alive then
        res.head = "ЖДАТЬ РЕСПАВН"
        res.head_col = COL.gray
        local rt = Hero.GetRespawnTime(me) - GameRules.GetGameTime()
        if rt > 0 then res.reasons[#res.reasons + 1] = { t = "Респавн через " .. mmss(rt), c = COL.white } end
        if tstats then
            local bb = tstats.buyback_cooldown_time or 0
            if bb > 0 then res.reasons[#res.reasons + 1] = { t = "Выкуп через " .. mmss(bb), c = COL.gray }
            else res.reasons[#res.reasons + 1] = { t = "Выкуп готов — используй, если есть цель", c = COL.green } end
        end
        fill_stats()
        return res
    end

    -- отступление
    if hp_pct < 0.30 then
        res.head = "ОТСТУПИТЬ"
        res.head_col = COL.red
        res.reasons[#res.reasons + 1] = {
            t = ("HP %d%% — откатись, подлечись, не лезь"):format(math.floor(hp_pct * 100)),
            c = COL.white,
        }
        fill_stats()
        return res
    end

    -- шанс на фраг
    local kill_target = nil
    for _, e in ipairs(enemies) do
        if e.alive and e.visible then
            local d = my_pos:Distance2D(e.pos)
            local e_hp = e.max_hp > 0 and e.hp / e.max_hp or 1
            if e_hp < 0.45 and d < 900 and e.lvl <= my_lvl + 1 then
                if role == 4 then
                    -- саппорт: только с союзником рядом
                    for _, h in pairs(Heroes.GetAll()) do
                        if h and h ~= me and Entity.IsAlive(h) and not NPC.IsIllusion(h)
                            and Entity.GetTeamNum(h) == my_team
                            and Entity.GetAbsOrigin(h):Distance2D(e.pos) < 1200 then
                            kill_target = { e = e, d = d, e_hp = e_hp }
                            break
                        end
                    end
                elseif mana > my_lvl * 12 or hp_pct > 0.6 then
                    if has_offensive_spell(me, mana) or d < 500 then
                        kill_target = { e = e, d = d, e_hp = e_hp }
                    end
                end
            end
        end
    end

    -- нетворс-ориентир
    local nw, expected, ratio = nil, nil, nil
    if tstats and clock > 300 then
        nw = tstats.networth or 0
        expected = (ROLE_GPM[role] or 400) * (clock / 60)
        ratio = expected > 0 and nw / expected or 1
    end

    -- пуш: мёртвые враги + состояние башен
    local push_ready = dead_enemies >= 2 and clock >= 720
    local enemy_tower_hp = nil
    for _, tw in pairs(Towers.GetAll()) do
        if tw and Entity.GetTeamNum(tw) ~= my_team then
            local th = Entity.GetHealth(tw)
            local tm = Entity.GetMaxHealth(tw)
            if tm > 0 then
                local p = th / tm
                if enemy_tower_hp == nil or p < enemy_tower_hp then enemy_tower_hp = p end
            end
        end
    end

    -- выбираем заголовок по приоритету
    if dead_teammates >= 3 and clock >= 600 then
        res.head = "ФАРМИТЬ ОСТОРОЖНО"
        res.head_col = COL.orange
        res.reasons[#res.reasons + 1] = {
            t = ("%d союзника мертвы — не лезь один"):format(dead_teammates),
            c = COL.white,
        }
    elseif kill_target then
        res.head = "ИСКАТЬ ФРАГ"
        res.head_col = COL.green
        res.reasons[#res.reasons + 1] = {
            t = ("%s: HP %d%, дистанция %d"):format(
                kill_target.e.short, math.floor(kill_target.e_hp * 100), math.floor(kill_target.d)),
            c = COL.white,
        }
    elseif push_ready then
        res.head = "ПУШИТЬ"
        res.head_col = COL.green
        res.reasons[#res.reasons + 1] = {
            t = ("%d врага мертвы — дави башню/объектив"):format(dead_enemies),
            c = COL.white,
        }
        if enemy_tower_hp and enemy_tower_hp < 0.5 then
            res.reasons[#res.reasons + 1] = {
                t = "Башня противника на " .. math.floor(enemy_tower_hp * 100) .. "%",
                c = COL.cyan,
            }
        end
    elseif clock < 600 then
        res.head = "ФАРМИТЬ"
        res.head_col = COL.white
        res.reasons[#res.reasons + 1] = { t = "Линия: держи ластхиты, забирай волны", c = COL.white }
        if role == 4 then
            res.reasons[#res.reasons + 1] = { t = "Стакай крипы в :53–:56, смотри руны", c = COL.cyan }
        end
    elseif ratio and ratio < 0.8 then
        res.head = "ФАРМИТЬ"
        res.head_col = COL.orange
        res.reasons[#res.reasons + 1] = {
            t = ("Отстаёшь по фарму: NW %d vs ориентир %d"):format(nw, math.floor(expected)),
            c = COL.white,
        }
        res.reasons[#res.reasons + 1] = { t = "Сейв: волны + стаки, без лишних драк", c = COL.gray }
    elseif ratio and ratio > 1.15 and clock >= 900 then
        res.head = "ДАВИТЬ ПРЕИМУЩЕСТВО"
        res.head_col = COL.green
        res.reasons[#res.reasons + 1] = {
            t = ("Фарм опережает: NW %d vs ориентир %d"):format(nw, math.floor(expected)),
            c = COL.white,
        }
        res.reasons[#res.reasons + 1] = { t = "Группируйся с тимой, ломай башни", c = COL.cyan }
    elseif role == 4 then
        res.head = "ПОМОГАТЬ ТИМЕ"
        res.head_col = COL.cyan
        res.reasons[#res.reasons + 1] = { t = "Варды, смок с кором, стаки — определяй игру", c = COL.white }
    elseif enemy_tower_hp and enemy_tower_hp < 0.4 and dead_enemies >= 1 then
        res.head = "ПУШИТЬ"
        res.head_col = COL.green
        res.reasons[#res.reasons + 1] = { t = "Башня противника почти упала — забирай", c = COL.white }
    else
        res.head = "ФАРМИТЬ ДО СПАЙКА"
        res.head_col = COL.white
        res.reasons[#res.reasons + 1] = { t = "Держи фарм, готовься к ближайшему объективу", c = COL.white }
    end

    if hp_pct < 0.5 then
        res.reasons[#res.reasons + 1] = {
            t = ("HP %d%% — будь осторожен"):format(math.floor(hp_pct * 100)),
            c = COL.orange,
        }
    end

    fill_stats()
    return res
end
--#endregion

--#region think (раз в секунду)
local function think()
    if not Engine.IsInGame() then return end
    local me = Heroes.GetLocal()
    if not me then return end

    local now = GlobalVars.GetCurTime()
    if now - state.last_think < 1.0 then return end
    state.last_think = now

    local clock = GameRules.GetDOTATime()
    if clock < state.last_clock then state.notified = {} end -- новый матч
    state.last_clock = clock

    local role = (ui.role:Get() or 0) + 1
    local my_player = Players.GetLocal()

    -- герой и подпись в меню
    local unit = NPC.GetUnitName(me)
    if displayed_hero ~= unit or displayed_role ~= role then
        displayed_hero = unit
        displayed_role = role
        local display = Engine.GetDisplayNameByUnitName(unit) or pretty_hero(unit)
        ui.hero_label:Name(("Герой: %s  (роль: %s)"):format(display, ROLE_NAMES[role]))
    end
    local display = Engine.GetDisplayNameByUnitName(unit) or pretty_hero(unit)

    -- противники
    local my_team = Entity.GetTeamNum(me)
    local enemies = {}
    for _, h in pairs(Heroes.GetAll()) do
        if h and h ~= me and not NPC.IsIllusion(h) and Entity.IsNPC(h)
            and Entity.GetTeamNum(h) ~= my_team then
            enemies[#enemies + 1] = {
                ent = h,
                name = NPC.GetUnitName(h),
                short = short_hero(NPC.GetUnitName(h)),
                alive = Entity.IsAlive(h),
                visible = NPC.IsVisible(h),
                hp = Entity.GetHealth(h),
                max_hp = Entity.GetMaxHealth(h),
                lvl = NPC.GetCurrentLevel(h),
                pos = Entity.GetAbsOrigin(h),
                items = get_item_list(h),
            }
        end
    end

    local owned = get_items(me)

    -- панельные данные
    state.header = ("КОУЧ · %s · роль: %s"):format(display, ROLE_NAMES[role])
    state.build_lines = build_lines(me, owned, role, enemies)

    local adv = compute_advice(me, clock, role, enemies, my_player)
    state.head = adv.head
    state.head_col = adv.head_col or COL.white
    state.reasons = adv.reasons or {}
    state.stats = adv.stats
    state.timings = calc_timings(clock)

    -- ближайший объектив в советы, если скоро
    for _, e in ipairs(state.timings) do
        if e.at and e.at >= clock and e.at - clock < 45 then
            state.reasons[#state.reasons + 1] = {
                t = ("%s через %s"):format(e.label, mmss(e.at - clock)),
                c = COL.gold,
            }
            break
        end
    end

    -- закупы противников
    local elines = {}
    for _, e in ipairs(enemies) do
        local keys = {}
        for _, it in ipairs(e.items) do
            if KEY_ITEMS[norm(it)] then keys[#keys + 1] = pretty_item(it) end
        end
        local status
        if not e.alive then
            elines[#elines + 1] = ("%s — мёртв"):format(e.short)
        else
            status = e.visible and "" or ", невидим"
            if #keys > 0 then
                elines[#elines + 1] = ("%s: %s%s"):format(e.short, table.concat(keys, ", "), status)
            else
                elines[#elines + 1] = ("%s: ключевых закупов нет%s"):format(e.short, status)
            end
        end
    end
    state.enemy_lines = elines

    check_notifications(clock)
end
--#endregion

--#region Callbacks
function coach.OnUpdate()
    think()
end

function coach.OnDraw()
    if not ui.enable:Get() then return end
    if not Engine.IsInGame() then return end
    if not state.header or not state.head then return end

    local lines = {}
    local function push(text, color, size, gap)
        lines[#lines + 1] = { t = text, c = color, s = size or 14, g = gap or 0 }
    end

    push(state.header, COL.gold, 16, 0)

    if ui.show_advice:Get() then
        push("ЧТО ДЕЛАТЬ", COL.gold, 14, 8)
        push(state.head, state.head_col, 16, 2)
        for _, r in ipairs(state.reasons) do push(r.t, r.c, 14, 0) end
    end

    if ui.show_build:Get() then
        push("БИЛД И КОНТР", COL.gold, 14, 8)
        for _, l in ipairs(state.build_lines) do push(l.t, l.c, 14, l.gap or 0) end
    end

    if ui.show_timings:Get() then
        push("ТАЙМИНГИ (7.42)", COL.gold, 14, 8)
        for _, e in ipairs(state.timings) do
            if e.at then
                push(("+ %s — %s"):format(mmss(e.at - GameRules.GetDOTATime()), e.label), COL.green, 14, 0)
            else
                push("• " .. e.label, COL.gray, 14, 0)
            end
        end
    end

    if ui.show_enemy:Get() and #state.enemy_lines > 0 then
        push("ЗАКУПЫ ПРОТИВНИКОВ", COL.gold, 14, 8)
        for _, l in ipairs(state.enemy_lines) do push(l, COL.white, 14, 0) end
    end

    if state.stats then
        push(state.stats, COL.gray, 14, 8)
    end

    -- геометрия панели
    local max_w = 0
    local total_h = 16
    for _, l in ipairs(lines) do
        local sz = Render.TextSize(font, l.s, l.t)
        if sz.x > max_w then max_w = sz.x end
        total_h = total_h + 17 + l.g
    end
    local W = max_w + 26
    local scr = Render.ScreenSize()
    local x0 = scr.x - W - 18
    local y0 = ui.panel_y:Get() + 40

    Render.FilledRect(Vec2(x0, y0), Vec2(x0 + W, y0 + total_h), COL.bg, 6)

    local y = y0 + 8
    for _, l in ipairs(lines) do
        y = y + l.g
        Render.Text(font, l.s, l.t, Vec2(x0 + 13, y), l.c)
        y = y + 17
    end
end

function coach.OnGameEnd()
    state.header = nil
    state.head = nil
    state.reasons = {}
    state.timings = {}
    state.enemy_lines = {}
    state.build_lines = {}
    state.stats = nil
    state.notified = {}
    displayed_hero = nil
    displayed_role = nil
end
--#endregion

return coach
