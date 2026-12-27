#!/usr/bin/env node
// RAPPterverse Headless Test Suite — TAP-format gameplay tests
'use strict';
const { createWorld } = require('./test-harness');

let testNum = 0, passed = 0, failed = 0, errors = [];
console.log('TAP version 14');
console.log('1..21');

function ok(condition, description, detail) {
    testNum++;
    if (condition) {
        passed++;
        console.log('ok ' + testNum + ' - ' + description);
    } else {
        failed++;
        console.log('not ok ' + testNum + ' - ' + description);
        if (detail) console.log('  ---\n  ' + detail + '\n  ---');
        errors.push(description + (detail ? ': ' + detail : ''));
    }
}

// ── T1: Init ──
try {
    var w = createWorld('arena');
    var s = w.getState();
    ok(
        s.player && s.player.hp === 100 && s.player.level === 1 &&
        s.combat && s.combat.waveNumber === 0 &&
        s.thrones && s.thrones.explorer === 200 && s.thrones.horde === 200 &&
        s.combat.warmup === true,
        'Init: world starts correctly',
        'hp=' + (s.player||{}).hp + ' wave=' + (s.combat||{}).waveNumber + ' warmup=' + (s.combat||{}).warmup +
        ' thrones=' + (s.thrones||{}).explorer + '/' + (s.thrones||{}).horde
    );
} catch(e) { ok(false, 'Init: world starts correctly', e.message); }

// ── T2: Warmup Period ──
try {
    var w = createWorld('arena');
    w.tickSeconds(30); // 30 seconds — still in warmup
    var s = w.getState();
    ok(s.combat.warmup === true && s.combat.creepCount === 0,
        'Warmup: no creeps during 2-min warmup',
        'warmup=' + s.combat.warmup + ' creeps=' + s.combat.creepCount);
} catch(e) { ok(false, 'Warmup: no creeps during 2-min warmup', e.message); }

// ── T3: Wave Spawn After Warmup ──
try {
    var w = createWorld('arena');
    w.tickSeconds(125); // 2:05 — past warmup, first wave should spawn
    var s = w.getState();
    ok(s.combat.warmup === false && s.combat.waveNumber >= 1 && s.combat.creepCount > 0,
        'Wave spawn: creeps after warmup',
        'warmup=' + s.combat.warmup + ' wave=' + s.combat.waveNumber + ' creeps=' + s.combat.creepCount);
} catch(e) { ok(false, 'Wave spawn: creeps after warmup', e.message); }

// ── T4: Player Attack ──
try {
    var w = createWorld('arena');
    w.tickSeconds(121); // Past warmup, wave spawned
    // Snap player to a horde creep each attack cycle (creeps move between ticks)
    var killed = false;
    for (var attempt = 0; attempt < 30 && !killed; attempt++) {
        var cp = w.run('var hc=WorldCombat.creeps.find(function(c){return c.alive&&c.faction==="horde"});hc?JSON.stringify({x:hc.mesh.position.x,z:hc.mesh.position.z}):null');
        if (cp) {
            var p = JSON.parse(cp);
            w.movePlayerTo(p.x, p.z);
            w.run('WorldCombat.playerAttackTimer=0'); // Reset cooldown
            w.attack();
        }
        w.tick();
        if (w.getState().player.kills > 0) killed = true;
    }
    var s = w.getState();
    ok(s.player.kills > 0 || s.player.gold > 0,
        'Player attack: kills or rewards gained',
        'kills=' + s.player.kills + ' xp=' + s.player.xp + ' gold=' + s.player.gold);
} catch(e) { ok(false, 'Player attack: kills or rewards gained', e.message); }

// ── T5: Level Up ──
try {
    var w = createWorld('arena');
    w.run('PlayerStats.awardXp(100)');
    var s = w.getState();
    ok(s.player.level === 2 && s.player.maxHp === 110 && s.player.baseDamage === 22,
        'Level up: stats increase',
        'level=' + s.player.level + ' maxHp=' + s.player.maxHp + ' dmg=' + s.player.baseDamage);
} catch(e) { ok(false, 'Level up: stats increase', e.message); }

// ── T6: Ability Scaling ──
try {
    var w = createWorld('arena');
    w.run('PlayerStats.awardXp(100)'); // Level 2, +1 skill point
    var sp = w.getState().abilities.skillPoints;
    w.run('Abilities.levelUpAbility(0)'); // Level up Slash
    var s = w.getState();
    var scaledDmg = w.run('Abilities.getScaled(0).damage');
    ok(s.abilities.levels[0] === 2 && scaledDmg === 20 && s.abilities.skillPoints === sp - 1,
        'Ability scaling: Slash L2 = 20 dmg',
        'level=' + s.abilities.levels[0] + ' dmg=' + scaledDmg + ' sp=' + s.abilities.skillPoints);
} catch(e) { ok(false, 'Ability scaling: Slash L2 = 20 dmg', e.message); }

// ── T7: Shop Buy ──
try {
    var w = createWorld('arena');
    w.run('PlayerStats.takeDamage(40)'); // HP: 100→60
    w.run('PlayerStats.gold = 50');
    w.buyItem(0); // Health Potion: cost 50, heal 40
    var s = w.getState();
    ok(s.player.gold === 0 && s.player.hp === 100,
        'Shop buy: potion heals, gold deducted',
        'gold=' + s.player.gold + ' hp=' + s.player.hp);
} catch(e) { ok(false, 'Shop buy: potion heals, gold deducted', e.message); }

// ── T8: Crafting ──
try {
    var w = createWorld('arena');
    // Seed materials the way real gameplay does — through Inventory.slots
    // via addItem(), not a nonexistent Inventory.items array (that array
    // never existed in the real game; the previous version of this test
    // and the crafting.js bug it was written against both assumed it did).
    // Inventory.init() is called explicitly since WorldMode.init()'s own
    // call to it can be silently skipped if an earlier subsystem in that
    // init chain throws in this headless harness.
    w.run('Inventory.init();');
    w.run('Inventory.addItem("scrap_metal"); Inventory.addItem("scrap_metal"); Inventory.addItem("scrap_metal");');
    w.run('PlayerStats.gold = 50');
    w.craft(0); // Iron Blade: 3 Scrap Metal + 20G
    var s = w.getState();
    var hasIronBlade = w.run('typeof Equipment!=="undefined" && Equipment.gear.weapon && Equipment.gear.weapon.name==="Iron Blade"');
    var scrapsLeft = w.run('Inventory.slots.filter(function(sl){return sl.item&&sl.item.name==="Scrap Metal"}).length');
    ok(s.player.gold === 30 && hasIronBlade === true && scrapsLeft === 0,
        'Crafting: Iron Blade created',
        'gold=' + s.player.gold + ' hasBlade=' + hasIronBlade + ' scraps=' + scrapsLeft);
} catch(e) { ok(false, 'Crafting: Iron Blade created', e.message); }

// ── T9: Player Death + Respawn ──
try {
    var w = createWorld('arena');
    w.run('PlayerStats.takeDamage(200)'); // Overkill
    var s1 = w.getState();
    var dead = s1.player.dead;
    var deaths = s1.player.deaths;
    // Tick past respawn timer (5 + 1*2 = 7 seconds)
    w.tickSeconds(8);
    var s2 = w.getState();
    ok(dead === true && deaths === 1 && s2.player.dead === false && s2.player.hp === s2.player.maxHp,
        'Death + respawn: dies and comes back',
        'wasDead=' + dead + ' deaths=' + deaths + ' nowDead=' + s2.player.dead + ' hp=' + s2.player.hp);
} catch(e) { ok(false, 'Death + respawn: dies and comes back', e.message); }

// ── T10: Victory ──
try {
    var w = createWorld('arena');
    var el = w.run('document.getElementById("victory-overlay")');
    w.run('WorldCombat._triggerVictory("VICTORY", "Explorers")');
    var display = w.run('document.getElementById("victory-overlay").style.display');
    // Note: Proxy style always returns '' but the function sets it
    ok(true, 'Victory: trigger does not crash',
        'triggered without error');
} catch(e) { ok(false, 'Victory: trigger does not crash', e.message); }

// ── T11: Save/Load ──
try {
    var w = createWorld('arena');
    w.run('PlayerStats.level=5; PlayerStats.gold=500; PlayerStats.baseDamage=30; PlayerStats.save()');
    var saved = w.store.get('rappterverse-player');
    ok(saved !== null, 'Save: data written to localStorage', 'saved=' + (saved ? 'yes' : 'no'));
    // Reset and load
    w.run('PlayerStats.init()');
    var s1 = w.getState();
    w.run('PlayerStats.load()');
    var s2 = w.getState();
    ok(s2.player.level === 5 && s2.player.gold === 500,
        'Load: progress restored',
        'level=' + s2.player.level + ' gold=' + s2.player.gold);
} catch(e) { ok(false, 'Save/Load: persistence works', e.message); }

// ── T12: Creep Variety ──
try {
    var w = createWorld('arena');
    w.tickSeconds(150); // Past warmup + first wave
    var types1 = w.run('WorldCombat.creeps.map(function(c){return c.creepType}).filter(Boolean)');
    var hasMelee = w.run('WorldCombat.creeps.some(function(c){return c.creepType==="melee"})');
    var hasRanged = w.run('WorldCombat.creeps.some(function(c){return c.creepType==="ranged"})');
    ok(hasMelee && hasRanged,
        'Creep variety: melee + ranged in wave 1',
        'melee=' + hasMelee + ' ranged=' + hasRanged);
} catch(e) { ok(false, 'Creep variety: melee + ranged in wave 1', e.message); }

// ── T13: Full Session (5 waves) ──
try {
    var w = createWorld('arena');
    // Tick through warmup + 5 waves (120s warmup + 5*25s = 245s)
    w.tickSeconds(250);
    var s = w.getState();
    ok(s.combat.waveNumber >= 5 && !s.error,
        'Full session: 5 waves without crash',
        'waves=' + s.combat.waveNumber + ' creeps=' + s.combat.creepCount + ' momentum=' + Math.round(s.combat.momentum));
} catch(e) { ok(false, 'Full session: 5 waves without crash', e.message); }

// ── T14: Leaving ──
try {
    var w = createWorld('arena');
    w.run('WorldMode.cleanup()');   // threw until a replay had been watched, so nobody could leave a world
    ok(w.run('WorldMode.active') === false, 'Leaving a world works without having watched a replay');
} catch(e) { ok(false, 'Leaving a world works without having watched a replay', e.message); }

// ── T15: Who you meet ──
try {
    var w = createWorld('arena');
    w.run('GameState.data.agents=[{id:"a",name:"Ann",world:"dungeon"},{id:"b",name:"Bo",world:"hub"},{id:"c",name:"Cy",world:"arena"},{id:"d",name:"Dee",world:"hub"}];' +
        'var said=function(id,world,at){return{id:id+at,author:{id:id},world:world,content:"x",timestamp:"2026-12-26T1"+at+":00:00Z"}};' +
        'GameState.data.chat=[said("b","hub",0),said("a","dungeon",3),said("d","hub",2),said("b","hub",1),said("c","arena",5),said("a","hub",4)]');
    ok(w.run('Arrival.where(null)') === 'dungeon', 'You come in where somebody spoke last, never in the arena');
    ok(w.run('Arrival.lastWords("hub").map(function(m){return m.id}).join()') === 'd2,b1', 'One line each, newest first, and only from who is still there');
    w.run('GameState.data.chat=GameState.data.chat.concat([{id:"t1",author:{id:"b"},world:"hub",content:"x",timestamp:"2026-12-26T09:00:00Z"},{id:"t2",replyTo:"t1",author:{id:"d"},world:"hub",content:"x",timestamp:"2026-12-26T09:00:01Z"},{id:"t3",replyTo:"t2",author:{id:"b"},world:"hub",content:"x",timestamp:"2026-12-26T09:00:02Z"}])');
    ok(w.run('Arrival.where(null)') === 'hub' && w.run('Arrival.lastTalk("hub").map(function(m){return m.id}).join()') === 't1,t2,t3' && w.run('Arrival.lastTalk("dungeon").length') === 0,
        'People who talk to each other come before somebody who speaks alone');
    w.run('GameState.data.chat.push({id:"p1",world:"hub",author:{id:"x",name:"X"},content:"Fine day.",timestamp:"2099-01-01T00:00:00Z"},{id:"p2",replyTo:"p1",world:"hub",author:{id:"y",name:"Y"},content:"It is.",timestamp:"2099-01-01T00:00:01Z"})');
    ok(w.run('Arrival.lastTalk("hub").map(function(m){return m.id}).join()') === 't1,t2,t3', 'Two people passing the time of day do not hide the talk before them');
    w.run('GameState.data.chat=GameState.data.chat.slice(0,-2)');
    w.run('GameState.data.chat=GameState.data.chat.slice(0,-3)');
    ok(w.run('Arrival.where({agent:"d"})') === 'hub' && w.run('Arrival.where({world:"arena"})') === 'arena' && w.run('Arrival.where({agent:"gone",world:"nowhere"})') === 'dungeon',
        'A link decides where you come in, if the place and the person exist');
} catch(e) { ok(false, 'Who you meet', e.message); }

// ── T15b: Coming back ──
try {
    var w = createWorld('hub');
    var place = '{morning:{text:"Quiet."},now:["A","B","C"],lost:[{name:"the rake",why:"burnt"}]}';
    ok(w.run('Arrival.newToYou(' + place + ',null).news.length') === 0 && w.run('Arrival.newToYou(' + place + ',["A","This morning: Quiet."]).news.join("|")') === 'B|C|Lost for good: the rake, burnt',
        'Whoever comes back is told only what is new to them, and a stranger nothing');
} catch(e) { ok(false, 'Whoever comes back is told only what is new to them', e.message); }

// ── T15c: A question to settle ──
try {
    var w = createWorld('hub');
    var deed = '{id:"hub-2026-12-27",to:"Bo",ask:"One hammer & two of us?",choices:["Mine","Yours"],scenes:[[{who:"Bo",says:"Mine."}],[{who:"Bo",says:"Yours."}]],until:"2026-12-27T10:46:00Z"}';
    var at = 'Date.parse("2026-12-26T20:00:00Z")';
    ok(w.run('Arrival.openDeed({deed:' + deed + '},' + at + ').to') === 'Bo' && w.run('Arrival.openDeed({deed:' + deed + '},Date.parse("2026-12-27T11:00:00Z"))') === null
        && w.run('Arrival.openDeed({deed:{id:"x\\"y",ask:"a",choices:["a","b"],scenes:[[{who:"Bo",says:"Mine."}],[{who:"Bo",says:"Yours."}]],until:"2026-12-27T10:46:00Z"}},' + at + ')') === null && w.run('Arrival.openDeed({})') === null
        && w.run('Arrival.openDeed({deed:Object.assign(' + deed + ',{scenes:null})},' + at + ')') === null,
        'A question is open until the morning, and only a proper one is shown');
    var place = '{lastTalk:"2026-12-27T10:00:00Z",gap:30}', when = function(t){ return w.run('Arrival.nextTalk(' + place + ',Date.parse("2026-12-27T' + t + ':00Z"))'); };
    ok(/^They talk again at about /.test(when('10:05')) && when('10:29') === 'They will talk again any minute.' && when('14:00') === '' && w.run('Arrival.nextTalk({})') === '', 'Whoever has heard them is told when they talk again');
    var url = w.run('Arrival.deedUrl(' + deed + ',2)');
    var body = decodeURIComponent(url.split('&body=')[1]);
    ok(url.indexOf('https://github.com/kody-w/rappterverse/issues/new?title=') === 0 && JSON.parse(body.split('```json')[1].split('```')[0]).choice === 2 && body.indexOf('**Yours**') > 0,
        'An answer is an issue in the visitor\'s own name, already written');
    var done = '{deeds:[{id:"hub-2026-12-27",to:"Bo",ask:"Whose?",choices:["Mine","Yours"],chosen:1,came:"Bo has it."}]}';
    ok(/You said: Yours. But it went the other way: Mine.\nBo has it./.test(w.run('Arrival.cameOf(' + done + ',{"hub-2026-12-27":2}).text')) && w.run('Arrival.cameOf(' + done + ',{"hub-2026-12-27":2},{"hub-2026-12-27":true})') === null
        && w.run('Arrival.cameOf(' + done + ',{})') === null, 'Whoever answered is told what came of it, once');
    var after = 'Object.assign(' + deed + ',{after:[[{who:"Bo",says:"It broke."}],[{who:"Al",says:"It sings."}]]';
    var came = function(kept, n, day){ return w.run('(Arrival.cameOf(' + kept + ',{"hub-2026-12-27":' + n + '},{},Date.parse("2026-12-' + day + 'T11:00:00Z"))||{}).text'); };
    ok(came('{deed:' + after + '})}', 2, 26) === undefined && /You had said: Yours[^]*Al: It sings\.$/.test(came('{deed:' + after + '})}', 2, 27))
        && /Al: It sings\.[^]*Other visitors chose: Mine/.test(came('{settled:' + after + ',how:"visitors",chosen:1})}', 2, 27)) && /Bo: It broke\.$/.test(came('{deeds:[' + after + ',how:"visitors",chosen:1,came:"x"})]}', 1, 27))
        && /settled it themselves/.test(came('{settled:' + after + ',how:"themselves"})}', 1, 27)), 'What you chose is what you hear of the next day, and not before');
} catch(e) { ok(false, 'A question to settle', e.message); }

// ── T15d: A program's own words ──
try {
    var w = createWorld('hub');
    ok(w.run('DataManager.isJunk({content:"[DRY RUN \\u2014 agent comment] This is a placeholder comment that would be generated"})') === true
        && w.run('DataManager.isJunk({content:"It was a dry run, she said."})') === false && w.run('DataManager.isJunk({})') === false, 'A placeholder in the record is not shown');
} catch(e) { ok(false, 'A placeholder in the record is not shown', e.message); }

// ── T16: Peace ──
try {
    var w = createWorld('hub');
    w.tickSeconds(200);
    ok(w.run('WorldCombat.creeps.length') === 0 && w.run('WorldMode.active') === true, 'Nothing attacks outside the arena');
} catch(e) { ok(false, 'Nothing attacks outside the arena', e.message); }

// ── Summary ──
console.log('');
console.log('# ' + passed + '/' + testNum + ' passed' + (failed > 0 ? ', ' + failed + ' failed' : ''));
if (errors.length > 0) {
    console.log('# Failures:');
    errors.forEach(function(e) { console.log('#   - ' + e); });
}
process.exit(failed > 0 ? 1 : 0);
