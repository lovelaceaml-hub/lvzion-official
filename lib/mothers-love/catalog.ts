/**
 * The Words of Mother's Love: the one campaign catalog for lvz.app (pages, Manage, reports and the TV
 * slide all read this file). The title, tagline, phrases, principles, colors and examples are word for
 * word as Anthony set them in the old campaign app; do not reword them.
 */
export const CAMPAIGN_TITLE="THE WORDS OF MOTHER'S LOVE";
export const CAMPAIGN_TAGLINE="Where a mother's love resides, peace abides.";
export type Expression={id:number;name:string;phrase:string;principle:string;color:string;example:string};
export const EXPRESSIONS:readonly Expression[]=Object.freeze([
 {id:1,name:'Greeting',phrase:'How Are You?',principle:'The first phrase to peace',color:'#FF977C',example:'Start with a friendly hello to a neighbor, a classmate, or someone serving your community.'},
 {id:2,name:'Gratitude',phrase:"Thank you. It's all thanks to you. You've worked hard.",principle:'Express gratitude even for small efforts and acts of kindness',color:'#FFD05F',example:'Thank someone for an everyday kindness, such as preparing a meal or helping you travel safely.'},
 {id:3,name:'Apology',phrase:"I'm sorry. It must have been hard on you.",principle:"A phrase that melts the heart by understanding the other's feelings first",color:'#FFAD69',example:'Consider how your words affected the other person. Acknowledge your mistake and take the first step toward reconciliation.'},
 {id:4,name:'Inclusiveness',phrase:"It's okay. I understand.",principle:'A phrase of forgiveness that embraces faults',color:'#F582AF',example:'Respond gently when someone makes a mistake, and help them move forward without embarrassment.'},
 {id:5,name:'Concession',phrase:'Please, after you.',principle:'When feeling impatient, take a breath and yield to others',color:'#82B0ED',example:'Make room for someone else when a queue or busy journey tests your patience.'},
 {id:6,name:'Respect',phrase:"I'd love to hear more about your thoughts.",principle:'When opinions differ, listen carefully to others',color:'#CE927E',example:'Give a different opinion your full attention before replying. Listening helps people feel respected.'},
 {id:7,name:'Encouragement',phrase:"I'll pray (or root) for you. Everything will go well.",principle:'Offer sincere support and encouragement',color:'#B293E7',example:'Encourage someone facing a difficult moment, and remind them that they have your support.'},
 {id:8,name:'Consideration',phrase:'Can I give you a hand with anything?',principle:'Consideration begins with paying attention to those around you',color:'#EF7A96',example:'Notice who could use practical help, then offer a manageable act of kindness.'},
 {id:9,name:'Compliment',phrase:"You're amazing. You're doing great!",principle:'Warm compliments bring happiness to both sides',color:'#BE9CEB',example:"Recognize someone's effort or progress with a thoughtful compliment that brightens their day."},
].map(e=>Object.freeze(e)));
export const expressionById=(id:number)=>EXPRESSIONS.find(e=>e.id===id);
/** Public address inside lvz.app (Anthony's choice ml-d08: /mothers-love). */
export const PUBLIC_PATH='/mothers-love';
export const MEMBER_PATH='/modules/mothers-love';
export const MAX_NAME=80;
export const MAX_MESSAGE=500;
