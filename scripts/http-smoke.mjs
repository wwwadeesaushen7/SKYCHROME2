import {spawn} from "node:child_process"; import path from "node:path"; import {readdir} from "node:fs/promises";
const dist=path.resolve(process.argv[2]||"dist"), port=4197;
const srv=spawn(process.execPath,[path.join(import.meta.dirname,"serve.mjs"),dist,String(port)],{stdio:"ignore"});
try{await new Promise(r=>setTimeout(r,500));
 const files=["/","/index.html","/favicon.svg","/account-config.json","/credits.html","/textures/manifest.json","/textures/rock-color.png","/audio/lobby-theme.mp3"];
 for(const f of await readdir(path.join(dist,"assets"))) if(!f.endsWith(".map")) files.push("/assets/"+f);
 for(const f of files){const r=await fetch(`http://127.0.0.1:${port}${f}`); const n=(await r.arrayBuffer()).byteLength; console.log(r.status,n,f); if(!r.ok||!n) throw new Error(f)}
 console.log("HTTP smoke OK",files.length,"files");
}finally{srv.kill()}
