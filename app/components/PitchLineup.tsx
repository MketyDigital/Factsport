'use client';
import { useId, useState } from 'react';
import { Shield } from 'lucide-react';

type Side = 'home' | 'away';
type Player = { name?: unknown; number?: unknown; is_starter?: unknown; position?: unknown };

function rosterFor(value: unknown): Player[] {
    return Array.isArray(value)
        ? value.filter((player): player is Player => !!player && typeof player === 'object' && !Array.isArray(player))
        : [];
}

function parseFormation(value: unknown): number[] | null {
    if (typeof value !== 'string' || !/^\d+(?:-\d+){1,4}$/.test(value.trim())) return null;
    const lines = value.trim().split('-').map(Number);
    if (lines.some((count) => !Number.isInteger(count) || count < 1 || count > 5) ||
        lines.reduce((sum, count) => sum + count, 0) !== 10) return null;
    return lines;
}

function playerName(player: Player): string {
    return typeof player.name === 'string' && player.name.trim() ? player.name.trim() : 'Player name unavailable';
}

function playerNumber(player: Player): string {
    const value = player.number;
    return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
        ? String(value).trim()
        : '';
}

function ShirtNumber({ player }: { player: Player }) {
    const label = playerNumber(player);
    return <>{label || <Shield size={12} aria-hidden="true" />}</>;
}

export default function PitchLineup({ data, dbData }: { data: any; dbData: any }) {
    const [activeTab, setActiveTab] = useState<Side>('home');
    const tablistId = useId();
    const source = data?.lineups;
    const rosters: Record<Side, Player[]> = {
        home: rosterFor(source?.home),
        away: rosterFor(source?.away),
    };
    const availableSides = (['home', 'away'] as const).filter((side) => rosters[side].length > 0);
    const activeSide: Side = rosters[activeTab].length > 0 ? activeTab : availableSides[0] || activeTab;
    const roster = rosters[activeSide];
    const starters = roster.filter((player) => player.is_starter === true);
    const bench = roster.filter((player) => player.is_starter === false);
    const formation = parseFormation(source?.formations?.[activeSide]);
    const canDrawPitch = starters.length === 11 && formation !== null;
    const teamNames: Record<Side, string> = {
        home: dbData?.home_team || 'Home team',
        away: dbData?.away_team || 'Away team',
    };

    const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, side: Side) => {
        if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
        const currentIndex = availableSides.indexOf(side);
        if (currentIndex < 0 || availableSides.length < 2) return;
        event.preventDefault();
        const nextIndex = event.key === 'Home' ? 0
            : event.key === 'End' ? availableSides.length - 1
            : event.key === 'ArrowRight' ? (currentIndex + 1) % availableSides.length
            : (currentIndex - 1 + availableSides.length) % availableSides.length;
        const nextSide = availableSides[nextIndex];
        setActiveTab(nextSide);
        document.getElementById(`${tablistId}-${nextSide}-tab`)?.focus();
    };

    if (availableSides.length === 0) {
        return (
            <div className="flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center">
                <Shield className="mb-3 text-slate-400" size={28} aria-hidden="true" />
                <p className="text-sm font-bold text-slate-800">Lineups not yet available</p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-600">The match data does not include a confirmed player list yet.</p>
            </div>
        );
    }

    const rows = canDrawPitch
        ? [[starters[0]], ...formation!.map((count, index) => {
            const start = 1 + formation!.slice(0, index).reduce((sum, value) => sum + value, 0);
            return starters.slice(start, start + count);
        })]
        : [];
    const activeColor = activeSide === 'home' ? 'bg-blue-600' : 'bg-red-600';

    return (
        <div className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div role="tablist" aria-label="Team lineups" aria-orientation="horizontal" className="flex border-b border-slate-200 bg-slate-50">
                {(['home', 'away'] as const).map((side) => {
                    const available = rosters[side].length > 0;
                    const selected = activeSide === side;
                    return (
                        <button
                            key={side}
                            id={`${tablistId}-${side}-tab`}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            aria-controls={`${tablistId}-panel`}
                            aria-label={`${teamNames[side]} lineup${available ? '' : ', not available'}`}
                            tabIndex={selected ? 0 : -1}
                            disabled={!available}
                            onClick={() => setActiveTab(side)}
                            onKeyDown={(event) => onTabKeyDown(event, side)}
                            className={`min-w-0 flex-1 truncate px-3 py-3 text-[10px] font-black uppercase tracking-widest transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-45 ${selected ? (side === 'home' ? 'border-b-2 border-blue-600 bg-blue-50 text-blue-700' : 'border-b-2 border-red-600 bg-red-50 text-red-700') : 'text-slate-600 hover:bg-white'}`}
                        >
                            {teamNames[side]}
                        </button>
                    );
                })}
            </div>

            <section id={`${tablistId}-panel`} role="tabpanel" aria-labelledby={`${tablistId}-${activeSide}-tab`} tabIndex={0} className="bg-slate-50 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 sm:p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900">{teamNames[activeSide]} XI</h3>
                    {canDrawPitch && <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-700">Verified formation: {source.formations[activeSide]}</span>}
                </div>

                {canDrawPitch ? (
                    <div className="relative mx-auto aspect-[3/4] w-full max-w-md overflow-hidden rounded-2xl border-4 border-white bg-[linear-gradient(160deg,#247a4d,#145c3d)] shadow-[0_15px_28px_rgba(15,52,35,0.22)]" role="group" aria-label={`${teamNames[activeSide]} starting eleven in the source formation ${source.formations[activeSide]}`}>
                        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col opacity-40">
                            {Array.from({ length: 8 }, (_, index) => <div key={index} className={`w-full flex-1 ${index % 2 === 0 ? 'bg-white/5' : 'bg-transparent'}`} />)}
                        </div>
                        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-0 h-32 w-32 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/40" />
                        <div aria-hidden="true" className="pointer-events-none absolute left-0 top-0 h-0 w-full border-t-2 border-white/40" />
                        <div className="absolute inset-0 z-10 flex flex-col justify-between px-2 py-6">
                            {rows.slice().reverse().map((row, rowIndex) => (
                                <div key={rowIndex} className="flex w-full items-center justify-around gap-1">
                                    {row.map((player, playerIndex) => (
                                        <div key={`${playerName(player)}-${playerIndex}`} className="flex max-w-[24%] flex-col items-center" aria-label={`${playerName(player)}, shirt number ${playerNumber(player) || 'unavailable'}`}>
                                            <span className={`mb-1 flex h-9 w-9 items-center justify-center rounded-xl border border-white/30 text-[11px] font-black text-white shadow-[0_7px_10px_rgba(0,0,0,0.35)] ring-2 ring-white/80 ${activeColor}`}><ShirtNumber player={player} /></span>
                                            <span className="max-w-full truncate rounded border border-white/10 bg-black/60 px-1.5 py-0.5 text-center text-[8px] font-bold text-white shadow-sm" title={playerName(player)}>{playerName(player).split(/\s+/).at(-1)}</span>
                                        </div>
                                    ))}
                                </div>
                            ))}
                        </div>
                    </div>
                ) : (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3" role="status">
                        <p className="text-xs font-bold text-amber-950">Pitch positions are not confirmed</p>
                        <p className="mt-1 text-xs leading-relaxed text-amber-900">Showing the supplied starting players in source order. The pitch graphic appears when a complete XI and valid formation are available.</p>
                    </div>
                )}

                {starters.length > 0 && (
                    <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                        <h4 className="mb-2 text-[10px] font-black uppercase tracking-wider text-slate-700">Starting players</h4>
                        <ol className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
                            {starters.map((player, index) => (
                                <li key={`${playerName(player)}-${index}`} className="flex min-w-0 items-center gap-2 text-xs text-slate-800">
                                    <span className="w-7 shrink-0 rounded bg-slate-100 px-1 py-0.5 text-center text-[10px] font-bold text-slate-700">{playerNumber(player) || '–'}</span>
                                    <span className="min-w-0 truncate font-semibold">{playerName(player)}</span>
                                    {typeof player.position === 'string' && player.position.trim() && <span className="ml-auto shrink-0 text-[10px] text-slate-500">{player.position.trim()}</span>}
                                </li>
                            ))}
                        </ol>
                    </div>
                )}

                {bench.length > 0 && (
                    <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                        <h4 className="mb-2 text-[10px] font-black uppercase tracking-wider text-slate-700">Substitutes</h4>
                        <ul className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
                            {bench.map((player, index) => (
                                <li key={`${playerName(player)}-${index}`} className="flex min-w-0 items-center gap-2 text-xs text-slate-800">
                                    <span className="w-7 shrink-0 rounded bg-slate-100 px-1 py-0.5 text-center text-[10px] font-bold text-slate-700">{playerNumber(player) || '–'}</span>
                                    <span className="min-w-0 truncate font-semibold">{playerName(player)}</span>
                                    {typeof player.position === 'string' && player.position.trim() && <span className="ml-auto shrink-0 text-[10px] text-slate-500">{player.position.trim()}</span>}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </section>
        </div>
    );
}
