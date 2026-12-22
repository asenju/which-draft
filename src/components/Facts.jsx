const pretty = key => key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./, c=>c.toUpperCase());

export default function Facts({ value }) {
  if (Array.isArray(value)) return <ul>{value.map((item,i)=><li key={i}><Facts value={item}/></li>)}</ul>;
  if (value && typeof value === 'object') return <dl>{Object.entries(value).filter(([key])=>key!=='fictional').map(([key,entry])=>
    <div key={key}><dt>{pretty(key)}</dt><dd><Facts value={entry}/></dd></div>)}</dl>;
  return String(value ?? '');
}
