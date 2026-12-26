// Run with node tests/for-you.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
global.window = {};
require('../assets/for-you.js');
let saved;
const memory = {getItem:()=>saved, setItem:(_,s)=>saved=s, removeItem:()=>saved=null};
const create = () => window.createPaperPolicy(s => s.toLowerCase().split(/\s+/), memory);
const paper = {type:'paper', title:'Audio forgery', tags:['voice'],domain:'audio'};
const other = {type:'paper', title:'Medical segmentation',domain:'medical'};
let agent = create();
agent.feedback(paper,3);
assert(agent.bonus(paper)>agent.bonus(other));
assert.equal(create().bonus(paper),agent.bonus(paper));
agent.feedback(paper,-3);
assert(agent.bonus(paper)<=agent.bonus(other));
for(let i=0;i<150;i++) agent.feedback(paper,2);
assert(agent.bonus(paper)>agent.bonus(other));
assert(saved.length < 20000);
agent.reset();
assert.equal(create().updates,0);
saved = 'broken';
assert.equal(create().updates,0);
memory.setItem = ()=>{ throw Error('quota'); };
agent.feedback(paper,1);
assert.equal(agent.updates,1);
const app = fs.readFileSync(__dirname+'/../assets/app.js','utf8');
const snippet = (a,b)=>app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
const S = {profile:{terms:{},opened:[]},classics:[],tab:'foryou'};
const rows = [other,paper].map((x,i)=>({...x,id:i,date:i?'2025-01-01':'2025-12-01'}));
const RR = {settings:{}};
const list = new Function('S','RR','policy','allPapers',`
 const RR_TIER_RANK={}, tokens=s=>s.split(' '),feedVisit=0;
 ${snippet('const adaptive =','function bump')}
 ${snippet('function score(it','const topInterests')}
 ${snippet('function venuePriority','function conceptCard')}
 return list;
`)(S,RR,agent,()=>rows);
assert.equal(list()[0].x.id,1);
RR.settings.personalRank='off';
assert.equal(list()[0].x.id,0);
RR.settings.personalRank='on';
rows[0].tier='A*';
assert.equal(list()[0].x.id,0);
console.log('Adaptive feed tests passed');
