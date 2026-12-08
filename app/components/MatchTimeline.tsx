'use client';
import { Clock, Zap, ArrowDownUp, AlertTriangle } from 'lucide-react';

const formatEventTime = (value: unknown) => {
    if (typeof value === 'number') {
        return Number.isSafeInteger(value) && value >= 0 ? String(value) : '—';
    }
    if (typeof value !== 'string') return '—';
    const normalized = value.trim().replace(/[’'′]+/g, '');
    return /^\d{1,3}(?:\+\d{1,2})?$/.test(normalized) ? normalized : '—';
};

export default function MatchTimeline({ events }: { events: any[] }) {
    const safeEvents = Array.isArray(events) ? events.filter(event => event && typeof event === 'object') : [];
    if (safeEvents.length === 0) return null;

    return (
        <div className="w-full mt-6 mb-2">
            <h4 id="match-timeline-heading" className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-6 px-2">
                <Clock size={14} className="text-blue-500" aria-hidden="true" /> Match Timeline
            </h4>
            
            <div className="fs-match-timeline relative w-full py-4">
                {/* The Center Vertical Line */}
                <div aria-hidden="true" className="fs-match-timeline-rail absolute left-1/2 top-0 bottom-0 w-[3px] -translate-x-1/2 rounded-full"></div>

                <div role="list" aria-labelledby="match-timeline-heading" className="flex flex-col gap-6">
                    {safeEvents.map((e, i) => {
                        const eventTime = formatEventTime(e.time);
                        const eventPlayer = typeof e.player === 'string' && e.player.trim() ? e.player.trim() : 'Match event';
                        const eventText = typeof e.text === 'string' && e.text.trim() ? e.text.trim() : 'Event details unavailable';
                        const eventSide = e.team === 'home' || e.team === 'away' ? e.team : null;
                        const isHome = eventSide === 'home';
                        const isNeutral = eventSide === null;
                        
                        // Decide Icon and Colors
                        let Icon = Zap;
                        let iconColor = "bg-slate-100 text-slate-500";
                        if (e.type === 'goal') { Icon = Zap; iconColor = "bg-yellow-400 text-white shadow-[0_0_10px_rgba(250,204,21,0.6)]"; }
                        if (e.type === 'card') { Icon = AlertTriangle; iconColor = "bg-yellow-400 text-white"; }
                        if (e.type === 'red-card') { Icon = AlertTriangle; iconColor = "bg-red-600 text-white"; }
                        if (e.type === 'sub') { Icon = ArrowDownUp; iconColor = "bg-blue-500 text-white"; }
                        if (e.type === 'var_overturn') { Icon = Clock; iconColor = "bg-slate-800 text-white"; }

                        return (
                            <div role="listitem" key={e.id || i} className={`fs-match-timeline-entry relative flex w-full items-center ${isHome ? 'justify-start' : isNeutral ? 'justify-center' : 'justify-end'} group`}>
                                
                                {/* Timeline Node (The Circle in the middle) */}
                                <div className="absolute left-1/2 z-10 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full border-[3px] border-white shadow-md motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110 motion-reduce:transform-none motion-reduce:transition-none md:h-9 md:w-9" style={{ background: isHome ? 'linear-gradient(145deg,#60a5fa,#1d4ed8)' : isNeutral ? 'linear-gradient(145deg,#cbd5e1,#64748b)' : 'linear-gradient(145deg,#f87171,#b91c1c)' }}>
                                    <span role="img" aria-label={eventTime === '—' ? 'Minute unavailable' : `Minute ${eventTime}`} className="text-[8px] md:text-[9px] font-black text-white">{eventTime}</span>
                                </div>

                                {/* The Content Box */}
                                {!isNeutral && (
                                    <div className={`w-[45%] flex ${isHome ? 'justify-end pr-5 md:pr-8' : 'justify-start pl-5 md:pl-8'}`}>
                                        <div className={`fs-match-timeline-card flex max-w-full items-center gap-2 md:gap-3 ${isHome ? 'flex-row-reverse text-right' : 'flex-row text-left'}`}>
                                            <div className={`w-6 h-6 md:w-8 md:h-8 rounded-full flex items-center justify-center shrink-0 shadow-sm ${iconColor}`}>
                                                <Icon size={12} strokeWidth={3} aria-hidden="true" />
                                            </div>
                                            <div className="flex flex-col">
                                                <span className="text-[10px] md:text-xs font-black text-slate-800 leading-tight">{eventPlayer}</span>
                                                <span className="text-[8px] font-bold text-slate-600 uppercase tracking-widest">{eventText}</span>
                                            </div>
                                        </div>
                                    </div>
                                )}
                                
                                {isNeutral && (
                                    <div className="z-20 mt-8 rounded-full border border-white/10 bg-slate-800 px-3 py-1 text-[9px] font-bold text-white shadow-lg">
                                        {eventText}{eventPlayer !== 'Match event' ? ` · ${eventPlayer}` : ''}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
