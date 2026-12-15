import {readdir,readFile,stat} from "node:fs/promises"; import {execFileSync} from "node:child_process"; import path from "node:path";
const root=path.resolve(import.meta.dirname,".."); let fail=0;
const walk=async d=>{let o=[];for(const e of await readdir(d,{withFileTypes:true})){const p=path.join(d,e.name);o.push(...(e.isDirectory()?await walk(p):[p]))}return o};
for(const f of [...(await walk(path.join(root,"src"))).filter(f=>f.endsWith(".js")),...(await walk(path.join(root,"scripts"))).filter(f=>f.endsWith(".mjs"))]){execFileSync(process.execPath,["--check",f]);}
const src=(await walk(path.join(root,"src"))).filter(f=>/\.(js|css)$/.test(f));
let all=""; for(const f of src) all+=(await readFile(f,"utf8")).split("\n").filter(l=>!l.trim().startsWith("//")).join("\n")+"\n";
if(/new \(void 0\)/.test(all)){console.error("undefined constructor in source");fail++}
const requireFile=async p=>{try{const s=await stat(p); if(!s.isFile()||!s.size) throw 0}catch{console.error("missing/empty",p);fail++}};
for(const name of ["grass-color.jpg","hangar.hdr","ice-color.jpg","ice-normal.jpg","ice-rough.jpg","rock-color.png","rock-normal.png","rock-rough.png","sand-color.jpg","sky-dawn.hdr","manifest.json"]) await requireFile(path.join(root,"public/textures",name));
for(const name of ["index.html","public/account-config.json","public/favicon.svg","public/credits.html","public/audio/lobby-theme.mp3","public/audio/match-theme.mp3"]) await requireFile(path.join(root,name));
const shim=await readFile(path.join(root,"src/three.js"),"utf8");
const exported=new Set([...shim.matchAll(/\bas\s+([A-Za-z0-9_]+)/g)].map(m=>m[1]));
for(const m of shim.matchAll(/export\s+(?:class|const|function)\s+([A-Za-z0-9_]+)/g)) exported.add(m[1]);
for(const m of all.matchAll(/\bT\.([A-Z][A-Za-z0-9]*|mergeGeometries)\b/g)){if(!exported.has(m[1])){console.error("shim missing export",m[1]);fail++}}
const version=JSON.parse(await readFile(path.join(root,"package.json"),"utf8")).version;
for(const f of ["src/game.js","public/credits.html"]){if(!(await readFile(path.join(root,f),"utf8")).includes(version)){console.error("version mismatch",f,version);fail++}}
console.log(fail?`check FAILED ${fail}`:"check OK: syntax, shim exports, textures, core references"); process.exit(fail?1:0);
