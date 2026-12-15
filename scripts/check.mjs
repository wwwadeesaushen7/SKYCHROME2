import {readdir,readFile,stat} from "node:fs/promises"; import {execFileSync} from "node:child_process"; import path from "node:path";
const root=path.resolve(import.meta.dirname,".."); let fail=0;
const walk=async d=>{let o=[];for(const e of await readdir(d,{withFileTypes:true})){const p=path.join(d,e.name);o.push(...(e.isDirectory()?await walk(p):[p]))}return o};
for(const f of (await walk(path.join(root,"src"))).filter(f=>f.endsWith(".js"))){execFileSync(process.execPath,["--check",f]);}
const src=(await walk(path.join(root,"src"))).filter(f=>/\.(js|css)$/.test(f));
let all=""; for(const f of src) all+=await readFile(f,"utf8")+"\n";
if(/new \(void 0\)|T\.Vector4/.test(all)&&!/class Vector4/.test(all)){console.error("missing Vector4");fail++}
for(const name of ["grass-color.jpg","hangar.hdr","ice-color.jpg","ice-normal.jpg","ice-rough.jpg","rock-color.png","rock-normal.png","rock-rough.png","sand-color.jpg","sky-dawn.hdr","manifest.json"]){try{await stat(path.join(root,"public/textures",name))}catch{console.error("missing texture",name);fail++}}
for(const name of ["index.html","public/account-config.json","public/favicon.svg","public/credits.html","public/audio/lobby-theme.mp3","public/audio/match-theme.mp3"]){try{await stat(path.join(root,name))}catch{console.error("missing",name);fail++}}
// every T.* capital export used must exist in shim
const shim=await readFile(path.join(root,"src/three.js"),"utf8");
for(const m of all.matchAll(/\bT\.([A-Z][A-Za-z0-9]*|mergeGeometries)\b/g)){if(!new RegExp(`\\b${m[1]}\\b`).test(shim)){console.error("shim missing",m[1]);fail++}}
console.log(fail?`check FAILED ${fail}`:"check OK: syntax, shim exports, textures, core references"); process.exit(fail?1:0);
