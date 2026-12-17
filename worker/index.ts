import handler from "vinext/server/fetch-handler";
import { GET as liveStream } from "../app/api/media/live/matches/[id]/stream/route";

export { LiveMatchFanout } from "../workers/factsport-live-match-fanout.mjs";

// Preserve the native Cloudflare 101 Response and its webSocket property.
// Framework response processing must not wrap or clone an upgrade response.
export default {
  async fetch(request: Request, ...args: Parameters<typeof handler.fetch> extends [any,...infer Rest]?Rest:never) {
    const url=new URL(request.url);
    const match=/^\/api\/media\/live\/matches\/([0-9a-f-]{36})\/stream$/i.exec(url.pathname);
    const publicHost=/^(?:www\.)?factsport\.com$|^factsport-v2-staging\.[a-z0-9-]+\.workers\.dev$/i.test(url.hostname);
    if(match&&publicHost&&request.method==='GET'&&request.headers.get('upgrade')?.toLowerCase()==='websocket'){
      return liveStream(request,{params:{id:match[1]}});
    }
    return handler.fetch(request,...args);
  }
};
