const clientId = "Iv23limDbVicCFlFxSBr";
const owner = "magiclab-coding";
const repo = "https://api.github.com/repos/magiclab-coding/panel-kanban";
const cookie = (key,value,age) => "__Host-"+key+"="+encodeURIComponent(value)+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+age;
async function oauth(path,params) {
  const res = await fetch("https://github.com/"+path,{method:"POST",headers:{Accept:"application/json"},body:new URLSearchParams({client_id:clientId,...params})});
  if (!res.ok) throw new Error("OAuth no disponible");
  return res.json();
}
module.exports = async function handler(req,res) {
  res.setHeader("Cache-Control","private, no-store");
  if(req.method!=="POST" || req.headers.origin!=="https://panel-kanban.vercel.app" || !req.headers["content-type"]?.startsWith("application/json")) return res.status(403).json({error:"Petición no permitida"});
  const input=req.body||{};
  const credential=req.cookies?.["__Host-session"];
  const github=(url,options={},token=credential)=>fetch(url,{...options,headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","Content-Type":"application/json","User-Agent":"Panel-Kanban"}});
  try {
    if(input.action==="start") {
      const device=await oauth("login/device/code",{});
      if(!device.device_code) return res.status(503).json({error:"No se pudo iniciar la autorización"});
      res.setHeader("Set-Cookie",cookie("device",device.device_code,device.expires_in));
      return res.json({code:device.user_code,interval:device.interval,expires:device.expires_in});
    }
    if(input.action==="poll") {
      const device=req.cookies?.["__Host-device"];
      if(!device) return res.status(401).json({error:"Autorización caducada"});
      const result=await oauth("login/oauth/access_token",{grant_type:"urn:ietf:params:oauth:grant-type:device_code",device_code:device});
      if(!result.access_token) return res.json({status:result.error});
      const who=await github("https://api.github.com/user",{},result.access_token);
      if(!who.ok || (await who.json()).login!==owner) return res.status(403).json({error:"Cuenta no autorizada"});
      res.setHeader("Set-Cookie",[cookie("session",result.access_token,Math.min(result.expires_in||28800,28800)),cookie("device","",0)]);
      return res.json({status:"ready"});
    }
    if(input.action==="logout") {
      res.setHeader("Set-Cookie",[cookie("session","",0),cookie("device","",0)]);
      return res.json({ok:true});
    }
    if(!credential) return res.status(401).json({error:"Conecta tu cuenta de GitHub"});
    const who=await github("https://api.github.com/user");
    if(!who.ok || (await who.json()).login!==owner) return res.status(401).json({error:"Vuelve a conectar GitHub"});
    let result;
    if(input.action==="create" && typeof input.title==="string" && input.title.trim() && input.title.length<=200) {
      result=await github(repo+"/issues",{method:"POST",body:JSON.stringify({title:input.title.trim()})});
    } else if(input.action==="state" && Number.isSafeInteger(input.number) && input.number>0 && ["open","closed"].includes(input.state)) {
      const target=repo+"/issues/"+input.number;
      const check=await github(target);
      if(!check.ok || (await check.json()).pull_request) return res.status(404).json({error:"Incidencia no encontrada"});
      result=await github(target,{method:"PATCH",body:JSON.stringify({state:input.state})});
    } else return res.status(400).json({error:"Operación no válida"});
    if(!result.ok) return res.status(result.status).json({error:"GitHub respondió "+result.status});
    const issue=await result.json();
    return res.json({number:issue.number,state:issue.state,url:issue.html_url,title:issue.title,id:issue.id});
  } catch {return res.status(502).json({error:"No se pudo contactar con GitHub. Comprueba el estado antes de reintentar."});}
};