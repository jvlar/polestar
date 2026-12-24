'use strict';
// A step's `when` conditions in plain words, for the planner's page ("Only if
// you have Hillman's Cloak and Bolt of Woolen Cloth"). The predicates are
// tools/lib/dsl/when.js's, as compiled.
//
//   conditionText(when, { data, stepOf }) -> string | null (no condition)
//     stepOf(label) -> the words for the step so labelled, or null

const fs = require('node:fs');
const path = require('node:path');
const { STANDINGS, specList } = require('../dsl/when');
const { taughtSpellName } = require('../dsl/tokens');
const { parseCsv } = require('../data/csv');
const { pinnedBuild, buildDir } = require('../data/pinned');
const { moneyText } = require('./goalfmt');

// Every spell name of the data's own client build (buffs and the like, which
// no skill line teaches); empty without its table.
const NAMES = new WeakMap();
function spellName(data, id) {
	const taught = taughtSpellName(data, id);
	if (taught) return taught;
	if (!NAMES.has(data)) {
		const pin = data.dir && pinnedBuild(data.meta);
		const file = pin && path.join(buildDir(data.dir, pin.build), 'SpellName.csv');
		NAMES.set(data, new Map(file && fs.existsSync(file) ? parseCsv(fs.readFileSync(file, 'utf8')).map((r) => [Number(r.ID), r.Name_lang]) : []));
	}
	return NAMES.get(data).get(Number(id)) || `spell ${id}`;
}

const standing = (v) => {
	const word = Object.keys(STANDINGS).find((k) => STANDINGS[k] === v) || String(v);
	return word[0].toUpperCase() + word.slice(1);
};

// One predicate -> [lead, thing]: predicates in a row with one lead share it.
function clause(p, { data, stepOf }) {
	const neg = !!p.neg;
	const item = () => {
		const it = data.item(p.item);
		return it && it.name ? String(it.name) : `item ${p.item}`;
	};
	const quest = (id = p.q) => {
		const q = data.quest(id);
		return `"${q && q.title ? q.title : `quest ${id}`}"`;
	};
	switch (p.k) {
		case 'level': {
			const n = p.frac ? `${p.n} (${Math.round(p.frac * 100)}%)` : p.n;
			return ['you are', { '<': `below level ${n}`, '<=': `level ${n} or below`, '>': `above level ${n}`, '>=': `level ${n} or higher` }[p.op]];
		}
		case 'money': return ['you have', `${{ '<': 'less than', '<=': 'at most', '>': 'more than', '>=': 'at least' }[p.op]} ${moneyText(p.n)}`];
		case 'has': return [neg ? "you don't have" : 'you have', `${p.n > 1 ? `${p.n} ` : ''}${item()}`];
		case 'equipped': return [neg ? "you aren't wearing" : 'you are wearing', item()];
		case 'upgrade': return ['', `${item()} is${neg ? ' not' : ''} an upgrade for you`];
		case 'onquest': return [neg ? "you aren't on" : 'you are on', [].concat(p.q).map(quest).join(' or ')];
		case 'complete': return ['', `${quest()} is${neg ? ' not' : ''} ready to turn in`];
		case 'turnedin': return [neg ? "you haven't turned in" : 'you have turned in', quest()];
		case 'available': return [neg ? "you can't accept" : 'you can accept', quest()];
		case 'group': return [neg ? 'you skip the group quest' : 'you do the group quest', quest()];
		case 'zone': case 'subzone': return [neg ? "you aren't in" : 'you are in', p.name];
		case 'bound': return [neg ? "your hearth isn't set to" : 'your hearth is set to', p.name];
		case 'dungeon': return [neg ? "you don't run" : 'you run', p.name];
		case 'taxi': return [neg ? "you don't know the flight path" : 'you know the flight path', p.name];
		case 'done': return ['', `${stepOf(p.label) || `step ${p.label}`} was${neg ? ' not' : ''} completed`];
		case 'skill': return ['', `your ${p.name || 'profession'} is ${neg ? 'below' : 'at least'} ${p.n}`];
		case 'cooldown': return ['', `${p.item != null ? item() : spellName(data, p.spell)} is ${neg ? 'ready' : 'on cooldown'}`];
		case 'knows': return [neg ? "you don't know" : 'you know', spellName(data, p.spell)];
		case 'spec': {
			const s = (specList(p.spell) || []).find(([id]) => id === p.spell);
			return [neg ? "you aren't specialised in" : 'you are specialised in', s ? s[1] : spellName(data, p.spell)];
		}
		case 'buff': return [neg ? "you don't have the buff" : 'you have the buff', spellName(data, p.spell)];
		case 'rep': return ['', `you are ${neg ? 'below' : 'at least'} ${standing(p.standing)}${p.points ? ` +${p.points}` : ''} with ${p.name || (data.faction(p.faction) || {}).name || `faction ${p.faction}`}`];
		case 'indoors': return ['', neg ? 'you are outdoors' : 'you are indoors'];
		case 'way': return [neg ? "you didn't pick the way" : 'you picked the way', `"${p.way}"`];
		default: return ['', `${neg ? 'not ' : ''}${p.k}`];
	}
}

const NEGATIVE = /n't\b|^you skip/;

function conditionText(when, names) {
	const groups = [];
	for (const p of when || []) {
		const [lead, thing] = clause(p, names);
		const last = groups[groups.length - 1];
		if (last && lead && last.lead === lead) last.things.push(thing);
		else groups.push({ lead, things: [thing] });
	}
	if (!groups.length) return null;
	// "you don't have A or B": neither of them.
	return `Only if ${groups.map((g) => `${g.lead ? `${g.lead} ` : ''}${g.things.join(NEGATIVE.test(g.lead) ? ' or ' : ' and ')}`).join(', and ')}`;
}

module.exports = { conditionText };
