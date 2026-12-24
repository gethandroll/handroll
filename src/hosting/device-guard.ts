import { DEVICES, type AppGrants } from '../contract';

// Safari and Firefox ignore the Permissions-Policy header, so each page also refuses, in its own script, the calls its grants do
// not cover. A frame the page makes, blank or of one of the app's files that is not a page, has its own functions, which
// this does not reach; the header does, where the browser honours it.
//
// Each function is replaced on its prototype, not configurable, so the page's code can neither delete nor replace it. One
// that the browser lacks (an insecure page, speech in Firefox) is left alone. Writing to one throws in a module, but for
// the old names on `Navigator`: libraries assign to those as they load (`navigator.getUserMedia = navigator.getUserMedia ||
// navigator.webkitGetUserMedia`, as Phaser does), so there a write is ignored and the name still gives the refusal.
// - `getUserMedia` and its old forms refuse with `NotAllowedError` when the call asks for a kind the app lacks.
// - A position call gives its error callback code 1, after a timeout as the browser does.
// - Speech recognition does what a browser does when the person says no: `start()` fires `error` with `not-allowed`,
//   then `end`, and does not throw.
// The page's code runs after this and may change any built-in, or pass an object that answers differently each time it
// is read. So a media call reads each kind once, decides with no method the page could have replaced, and hands the
// browser a new object of what it decided on.
// Chromium's own buttons that ask (`geolocation`, `camera`, `microphone` and `usermedia` elements) are left to the header,
// which it honours; no other browser has them.
// Nothing here may hold a `<`: the text sits in a `<script>`.
const PRELUDE =
  'const m=MISSING,no=(g)=>"This app has no "+g.map((x)=>\'"\'+x+\'"\').join(" and ")+(g.length>1?" grants. Ask for them":" grant. Ask for it")+" with change_app_grants.",' +
  'patch=(o,k,make,as=(f)=>({value:f,writable:false}))=>{if(o&&typeof o[k]==="function")Object.defineProperty(o,k,{...as(make(o[k])),configurable:false})};';

const MEDIA =
  'const call=Reflect.apply,cam=m.includes("camera"),mic=m.includes("microphone"),' +
  'ask=(c)=>{const v=c?.video||false,a=c?.audio||false,x=cam&&v,y=mic&&a;return{no:x||y?x&&y?["camera","microphone"]:x?["camera"]:["microphone"]:null,c:{__proto__:null,video:v,audio:a}}},deny=(g)=>new DOMException(no(g),"NotAllowedError");' +
  'patch(window.MediaDevices?.prototype,"getUserMedia",(o)=>function getUserMedia(c){const r=ask(c);return r.no?Promise.reject(deny(r.no)):call(o,this,[r.c])});' +
  'for(const k of["getUserMedia","webkitGetUserMedia","mozGetUserMedia"])patch(window.Navigator?.prototype,k,(o)=>function(c,ok,fail){const r=ask(c);if(!r.no)return call(o,this,[r.c,ok,fail]);setTimeout(()=>typeof fail==="function"&&fail(deny(r.no)))},(f)=>({get:()=>f,set(){}}));';

const SPEECH =
  'for(const p of new Set([window.SpeechRecognition,window.webkitSpeechRecognition].map((c)=>c?.prototype)))patch(p,"start",()=>function start(){const r=this,e=new Event("error");e.error="not-allowed";e.message=no(["microphone"]);setTimeout(()=>{r.dispatchEvent(e);r.dispatchEvent(new Event("end"))})});';

const LOCATION =
  'const here=window.Geolocation?.prototype,bad=()=>Object.create(window.GeolocationPositionError?.prototype??null,{code:{value:1},message:{value:no(["location"])}});let w=0;' +
  'patch(here,"getCurrentPosition",()=>function getCurrentPosition(ok,fail){typeof fail==="function"&&setTimeout(()=>fail(bad()))});' +
  'patch(here,"watchPosition",()=>function watchPosition(ok,fail){typeof fail==="function"&&setTimeout(()=>fail(bad()));return++w});';

/** The script that refuses, on an app's page, the camera, microphone and location calls its grants do not cover. */
export function deviceGuard(grants: AppGrants) {
  const missing: string[] = DEVICES.filter((device) => !grants[device]);
  if (!missing.length) return '';
  const lacks = (...devices: string[]) => devices.some((d) => missing.includes(d));
  const parts = [lacks('camera', 'microphone') ? MEDIA : '', lacks('microphone') ? SPEECH : '', lacks('location') ? LOCATION : ''];
  return `{${PRELUDE.replace('MISSING', JSON.stringify(missing))}${parts.join('')}}`;
}
