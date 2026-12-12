'use client';
import ViewerDateTime from './ViewerDateTime';
export default function MatchTime({date}:{date:string}) {
  return <span className="font-mono font-bold tracking-tighter"><ViewerDateTime date={date} format="time" /></span>;
}
