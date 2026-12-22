import type {Locator,Page} from '@playwright/test';
import {clock} from '../../lib/study-rooms/domain';

export function studyPicker(scope:Locator|Page,label:string){
 const escaped=label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 return scope.getByRole('button',{name:new RegExp('^'+escaped+'(?= |$)')}).and(scope.locator('[aria-haspopup="listbox"]'));
}

export async function chooseStudyOption(scope:Locator|Page,label:string,choice:string|number){
 await studyPicker(scope,label).click();
 await scope.getByRole('listbox',{name:label,exact:true})
  .getByRole('option',{name:typeof choice==='number'?clock(choice):choice,exact:true}).click();
}
