import { BookOpen, ChartNoAxesColumnIncreasing, CheckCircle2, CircleAlert, Percent, SkipForward, Target } from "lucide-react";
import type { Store } from "../lib/session";

export function StatisticsDashboard({store}:{store:Store}) {
  const records=Object.values(store.stats);
  const successes=records.reduce((total,record)=>total+record.success,0);
  const attempts=records.reduce((total,record)=>total+record.success+record.failed,0);
  const current = store.session?.phase === "finished" ? null : store.session;
  const totals = store.history.reduce((sum,session)=>({completed:sum.completed+session.completed,skipped:sum.skipped+session.skipped}),{completed:current?.completed ?? 0,skipped:current?.skipped ?? 0});
  const metrics=[
    {icon:BookOpen,label:"Изучено слов",value:records.filter(record=>record.success>0).length},
    {icon:CheckCircle2,label:"Заданий выполнено",value:totals.completed},
    {icon:SkipForward,label:"Заданий пропущено",value:totals.skipped},
    {icon:Target,label:"Успешных употреблений",value:successes},
    {icon:Percent,label:"Успешность",value:attempts ? `${Math.round(successes / attempts * 100)}%` : "—"},
    {icon:CircleAlert,label:"Грамматических ошибок",value:["grammar","word order","prepositions","articles"].reduce((count,type)=>count+(store.errors[type] ?? 0),0)},
  ];
  const difficult=store.vocabulary.filter(word=>store.stats[word.id]?.failed>0).sort((a,b)=>store.stats[b.id].failed-store.stats[a.id].failed).slice(0,5);
  const mistakes=Object.entries(store.errors).sort((a,b)=>b[1]-a[1]);
  return <div className="statistics">
    <div className="metrics">{metrics.map(({icon:Icon,label,value})=><div className="surface metric" key={label}><div className="section-icon"><Icon size={19}/></div><strong>{value}</strong><span>{label}</span></div>)}</div>
    <div className="stats-details">
      <section className="surface"><h2>Частые ошибки</h2>{mistakes.length ? <ul>{mistakes.map(([type,count])=><li key={type}><span>{type}</span><strong>{count}</strong></li>)}</ul> : <p>Здесь появятся отмеченные ошибки.</p>}</section>
      <section className="surface"><h2>Сложные слова</h2>{difficult.length ? <ul>{difficult.map(word=><li key={word.id}><span>{word.term}</span><strong>{store.stats[word.id].failed} неудачных попыток</strong></li>)}</ul> : <p>Слова появятся после неудачных попыток.</p>}</section>
    </div>
    <section className="surface"><div className="section-heading"><div className="section-icon"><ChartNoAxesColumnIncreasing size={20}/></div><div><h2>История сессий</h2><p>Результаты по темам и языкам</p></div></div>
      {store.history.length || current ? <div className="table-scroll"><table><thead><tr><th>Тема</th><th>Дата</th><th>Язык</th><th>Выполнено</th><th>Пропущено</th><th>Статус</th></tr></thead><tbody>
        {[...(current ? [current] : []),...store.history].map(session=><tr key={session.id}><td>{session.topic}</td><td>{new Date(session.started).toLocaleDateString("ru-RU")}</td><td>{session.settings.target} · {session.settings.level}</td><td>{session.completed} / {session.settings.tasks}</td><td>{session.skipped}</td><td>{"ended" in session ? "Завершена" : "В процессе"}</td></tr>)}
      </tbody></table></div> : <p>Начните первую сессию.</p>}
    </section>
  </div>;
}
