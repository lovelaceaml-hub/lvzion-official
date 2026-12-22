// A sheet's opening animation must not leave a transform on the open dialog: that would make the dialog the
// containing block for a picker's fixed popover (components/picker.tsx), which then lands off the sheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('ui-sheet animations keep no end state', ()=>{
 const css=readFileSync(new URL('../styles/lvz-ui.css',import.meta.url),'utf8');
 const rules=[...css.matchAll(/\.ui-sheet\[open\]\{animation:([^}]*)\}/g)].map(m=>m[1]);
 assert.ok(rules.length>=2,'both sheet animations found');
 for(const rule of rules)assert.doesNotMatch(rule,/\b(both|forwards)\b/,rule);
});
