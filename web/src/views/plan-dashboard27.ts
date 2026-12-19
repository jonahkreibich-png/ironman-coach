import {esc} from '../util';
import {t,num,duration} from '../../../shared/i18n';
import {SPORT_COLOR,ic} from '../icons';
import type {weekSummary} from '../../../shared/plan-summary26';
/* Auftrag 39: Minuten ohne „,0“ (vorher „0,0 min“, „405,0 Minuten“); Kommastelle nur, wenn es eine gibt (z. B. 45,5 min) */
const mins=(m:number)=>duration(m); // Auftrag 40: eine Schreibweise für Dauern („6 h 45 min“, „45 min 30 s“)
/** Read-only view of the exact same summary used by days, counts and week navigation. */
/* Auftrag 54 (6, Entwürfe A/B/C): compact = geplante Stunden und „x/y“ stehen schon im Wochenkopf – hier nur, was dazukommt */
export function renderPlanDashboard(summary:ReturnType<typeof weekSummary>, open=true, compact=false):string {
 const sports=new Map<string,{minutes:number;unknown:number}>();
 for(const row of summary.active){const sport=row.session.sport||'multi';const value=sports.get(sport)||{minutes:0,unknown:0};value.minutes+=row.plannedMinutes??0;if(row.plannedMinutes==null)value.unknown++;sports.set(sport,value);}
 const order=['swim','bike','run','strength','football'];
 const rows=[...sports].sort(([a],[b])=>(order.includes(a)?order.indexOf(a):99)-(order.includes(b)?order.indexOf(b):99));
 return '<section class="plan-dashboard" data-plan-design-summary aria-label="Wochenuebersicht"><h2 class="plan-dashboard-title"><button class="btn ghost block spread" data-act="plan-dashboard-toggle" aria-label="Dein Trainingsdashboard" aria-expanded="'+open+'" aria-controls="plan-dashboard-body"><span class="plan-dashboard-label" lang="de">Dein Trainings&shy;dashboard</span><span class="chev plan-dashboard-chevron" aria-hidden="true">'+ic('down')+'</span></button></h2><div id="plan-dashboard-body" '+(open?'':'hidden')+'>'+
 '<div class="plan-metrics">'+(compact?'':'<div class="plan-metric plan-metric-primary" data-dashboard-planned="'+summary.plannedMinutes+'" data-unknown-planned="'+summary.unknownPlannedMinutes+'"><span class="lbl">Aktiv geplant</span><div class="plan-metric-value">'+esc(num(summary.plannedMinutes/60,1))+' <small>h</small></div><p>'+esc(mins(summary.plannedMinutes))+(summary.unknownPlannedMinutes?' + ?':'')+'</p><span class="xs">'+summary.total+' Einheiten'+(summary.unknownPlannedMinutes?' · Dauer offen':'')+'</span></div>')+
 '<div class="plan-metric" data-dashboard-actual="'+summary.actualMinutes+'" data-unknown-actual="'+summary.unknownActualMinutes+'"><span class="lbl">Absolviert</span><div class="plan-metric-value">'+esc(num(summary.actualMinutes/60,1))+' <small>h</small></div>'+(compact?'':'<p>'+esc(mins(summary.actualMinutes))+' · '+summary.done+'/'+summary.total+' Einheiten abgeschlossen</p>')+'<span class="xs muted">'+(summary.unknownActualMinutes?'Erfasste Zeiten; Dauer offen bei weiteren Einheiten':summary.done?'Aus erfassten Istwerten':'Noch keine Einheit abgeschlossen')+'</span></div></div>'+
 '<div class="plan-sports"><h2>Sportverteilung <span class="xs muted">· aktive Planminuten</span></h2>'+rows.map(([sport,value])=>'<div class="plan-sport" data-dashboard-sport="'+esc(sport)+'" data-sport-minutes="'+value.minutes+'"><span>'+esc(t('sport.'+sport))+'</span><span class="plan-sport-track" aria-hidden="true"><i style="width:'+(summary.plannedMinutes?value.minutes/summary.plannedMinutes*100:0).toFixed(2)+'%;background:'+esc(SPORT_COLOR[sport]||'var(--rest)')+'"></i></span><span>'+esc(mins(value.minutes))+(value.unknown?' + ?':'')+'</span></div>').join('')+(!rows.length?'<p class="small muted">Noch keine Einheiten in dieser Woche.</p>':'')+'</div></div></section>';
}
