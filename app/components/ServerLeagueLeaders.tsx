import LeagueLeaders, { type LeaderboardSnapshot, type Leader } from '@/app/components/LeagueLeaders';
import { listCurrentCompetitionLeaderboardSnapshot } from '@/lib/adapters/postgres-homepage';
import { STATISTICS_LEAGUE_CODES } from '@/lib/media/competition-statistics.mjs';

export default async function ServerLeagueLeaders({leagueName, edition, compact=false}:{leagueName:string;edition?:string;compact?:boolean}) {
    const snapshot:LeaderboardSnapshot={goals:[],assists:[],unavailable:false};
    const code: string | undefined = (STATISTICS_LEAGUE_CODES as Record<string,string>)[leagueName];
    if(code && edition!=='unknown'){
        if(process.env.FACTSPORT_COMPETITIONS_BACKEND!=='postgres')snapshot.unavailable=true;
        else try{
            const rows=await listCurrentCompetitionLeaderboardSnapshot(code,edition);
            for(const row of rows){
                if(row.stat!=='goals'&&row.stat!=='assists')continue;
                const value=Number(row.value);
                if(!Number.isSafeInteger(value)||value<=0)continue;
                const entry:Leader={name:String(row.player_name),team:String(row.team_short_name||row.team_name),teamCrest:typeof row.team_crest==='string'?row.team_crest:undefined,value,season:String(row.season),playerId:String(row.player_id),appearances:row.appearances==null?null:Number(row.appearances)};
                if(row.stat==='goals')snapshot.goals.push(entry);
                else snapshot.assists.push(entry);
            }
        }catch{snapshot.unavailable=true;}
    }
    return <LeagueLeaders leagueName={leagueName} edition={edition} compact={compact} snapshot={snapshot}/>;
}
