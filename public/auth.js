// Keep the account module usable even when a CDN or the auth service fails.
let config={},createClient=null;
try {
 const r=await fetch('/api/config',{cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(r.ok)config=await r.json();
} catch {}
if(config.url&&config.key){
 for(const url of ['https://esm.sh/@supabase/supabase-js@2.49.4?bundle','https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm']){
   try{const mod=await import(url);if(typeof mod.createClient==='function'){createClient=mod.createClient;break;}}catch{}
 }
}
let client=null;
try{if(createClient&&config.url&&config.key)client=createClient(config.url,config.key,{auth:{flowType:'pkce',detectSessionInUrl:true}});}catch{}
function requireClient(){if(!client)throw new Error('Login service could not load. Refresh the page and try again.');return client;}
const checked=({data,error})=>{if(error)throw error;return data;};
export async function getSettings(){return {providers:{google:!!client&&config.google},disableSignup:!client};}
export async function getUser(){if(!client)return null;const {data}=await client.auth.getSession();return data.session?.user??null;}
export async function accessToken(){if(!client)return null;const {data,error}=await client.auth.getSession();return error?null:data.session?.access_token??null;}
export async function login(email,password){return checked(await requireClient().auth.signInWithPassword({email,password})).user;}
export async function signup(email,password,meta){const data=checked(await requireClient().auth.signUp({email,password,options:{data:meta,emailRedirectTo:location.origin+'/'}}));return {...data.user,emailVerified:!!data.session};}
export async function logout(){const {error}=await requireClient().auth.signOut();if(error)throw error;}
export async function oauthLogin(provider){checked(await requireClient().auth.signInWithOAuth({provider,options:{redirectTo:location.origin+'/'}}));}
export function onAuthChange(callback){client?.auth.onAuthStateChange((event,session)=>{if(event==='TOKEN_REFRESHED'||event==='INITIAL_SESSION')return;setTimeout(()=>callback(event,session?.user??null),0);});}
export async function handleAuthCallback(){return {user:await getUser()};}
