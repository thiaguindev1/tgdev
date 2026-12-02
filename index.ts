
import pg from "pg";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
const pool=new pg.Pool({connectionString:Bun.env.DATABASE_URL,max:5});
const admin=Bun.env.ADMIN_PASSWORD||"";
const fail=new Map();
async function db(q,a=[]){return (await pool.query(q,a)).rows;}
// Production uses the existing schema. Verify it without seeding or changing data.
const [integrity] = await db(`SELECT
  (SELECT count(*) FROM legacy_state WHERE id=1 AND revision>=0
    AND (payload IS NULL OR jsonb_typeof(payload)='object')) = 1 AS state_ok,
  (SELECT count(*) FROM site_asset_chunks WHERE asset='html') = 5 AS html_ok,
  (SELECT count(*) FROM site_asset_chunks WHERE asset='js') = 2 AS script_ok,
  NOT EXISTS (SELECT 1 FROM products WHERE qty<0) AS stock_ok,
  NOT EXISTS (SELECT 1 FROM moves m LEFT JOIN products p ON p.id=m.product_id
    WHERE m.product_id IS NOT NULL AND p.id IS NULL) AS movements_ok,
  EXISTS (SELECT 1 FROM devices LIMIT 1) AS has_devices,
  EXISTS (SELECT 1 FROM legacy_state_history LIMIT 1) AS has_history,
  EXISTS (SELECT 1 FROM sessions LIMIT 1) AS has_sessions`);
if(!integrity.state_ok||!integrity.html_ok||!integrity.script_ok||
   !integrity.stock_ok||!integrity.movements_ok){
  throw new Error("Falha na validação de integridade do PostgreSQL");
}
console.info("PostgreSQL: verificações de integridade concluídas");
const COMPAT_BOOT="(async()=>{\nconst keys=[\"estoque-coracao-imagem\",\"estoque-coracao-imagem-historico-v2\",\"coracao-imagens-inventario-computadores-v1\",\"coracao-imagens-selecao-inventario-ti-v2\"];\nconst nativeSet=Storage.prototype.setItem,nativeRemove=Storage.prototype.removeItem;\nlet revision=0,dirty=false,writing=false,conflict=false,timer=null;\nasync function api(method,data,path=\"/api/legacy\"){const res=await fetch(path,{method,headers:{\"Content-Type\":\"application/json\"},credentials:\"same-origin\",cache:\"no-store\",body:data===undefined?undefined:JSON.stringify(data)});const out=await res.json();if(!res.ok){const err=new Error(out.error||\"Erro do servidor\");err.status=res.status;throw err}return out}\nfunction warn(msg){let el=document.getElementById(\"cloud-warning\");if(!el){el=document.createElement(\"div\");el.id=\"cloud-warning\";el.style=\"position:fixed;bottom:12px;left:12px;z-index:99999;background:#fff1ce;color:#553f12;padding:12px;border-radius:9px;font:14px Arial;box-shadow:0 2px 15px #0002\";document.body.append(el)}el.textContent=msg}\nconst initial=await api(\"GET\");revision=initial.revision||0;\n\nconst sidebar=document.getElementById(\"sidebar\");\nconst menu=document.getElementById(\"mobileMenu\");\nconst footer=sidebar?.querySelector(\".side-bottom\");\nconst status=document.createElement(\"div\");\nstatus.className=\"ci-sync\";\nstatus.setAttribute(\"role\",\"status\");\nlet retryDelay=2000,connectionError=false;\nconst pending=()=>dirty||writing||conflict;\nfunction syncStatus(){\n  const offline=!navigator.onLine||connectionError;\n  const label=conflict?\"Alterações em conflito\":offline?(pending()?\"Alterações pendentes de envio\":\"Conexão interrompida\"):pending()?\"Salvando alterações…\":\"Dados sincronizados\";\n  if(status.textContent!==label)status.textContent=label;\n  status.dataset.state=conflict?\"error\":offline||pending()?\"pending\":\"ready\";\n  const mobile=document.querySelector(\".mobile-bar .online-dot\");\n  if(mobile){mobile.dataset.state=status.dataset.state;mobile.title=label;mobile.setAttribute(\"role\",\"img\");mobile.setAttribute(\"aria-label\",label)}\n}\nif(footer){\n  const signout=document.createElement(\"button\");\n  signout.className=\"ci-signout\";\n  signout.type=\"button\";\n  signout.textContent=\"Sair\";\n  signout.addEventListener(\"click\",async()=>{\n    if(pending()){warn(\"Aguarde a sincronização das alterações antes de sair.\");return}\n    signout.disabled=true;\n    try{\n      const result=await fetch(\"/api/logout\",{method:\"POST\",credentials:\"same-origin\"});\n      if(!result.ok&&result.status!==401)throw new Error(\"Falha ao sair\");\n      location.reload();\n    }catch{\n      warn(\"Não foi possível sair. Verifique a conexão e tente novamente.\");\n      signout.disabled=false;\n    }\n  });\n  footer.replaceChildren(status,signout);\n}\nsyncStatus();\nwindow.addEventListener(\"beforeunload\",event=>{\n  if(pending()){event.preventDefault();event.returnValue=\"\"}\n});\nwindow.addEventListener(\"offline\",syncStatus);\nwindow.addEventListener(\"online\",()=>{\n  if(dirty&&!conflict){clearTimeout(timer);void flush()}\n  syncStatus();\n});\nconst main=document.querySelector(\"main.content-wrap\");\nif(main){\n  main.id=main.id||\"conteudo-principal\";\n  main.tabIndex=-1;\n  const skip=document.createElement(\"a\");\n  skip.href=\"#\"+main.id;\n  skip.className=\"ci-skip\";\n  skip.textContent=\"Ir para o conteúdo\";\n  skip.addEventListener(\"click\",()=>main.focus());\n  document.body.prepend(skip);\n}\nif(sidebar&&menu){\n  const mobile=matchMedia(\"(max-width:760px)\");\n  menu.setAttribute(\"aria-controls\",sidebar.id);\n  function updateNav(){\n    const open=sidebar.classList.contains(\"open\");\n    const hidden=mobile.matches&&!open;\n    if(hidden&&sidebar.contains(document.activeElement))menu.focus();\n    sidebar.inert=hidden;\n    menu.setAttribute(\"aria-expanded\",String(open));\n    menu.setAttribute(\"aria-label\",open?\"Fechar menu\":\"Abrir menu\");\n    sidebar.querySelectorAll(\"button[data-view]\").forEach(button=>{\n      if(button.classList.contains(\"active\"))button.setAttribute(\"aria-current\",\"page\");\n      else button.removeAttribute(\"aria-current\");\n    });\n  }\n  new MutationObserver(updateNav).observe(sidebar,{attributes:true,subtree:true,attributeFilter:[\"class\"]});\n  mobile.addEventListener(\"change\",updateNav);\n  document.addEventListener(\"keydown\",event=>{\n    if(event.key===\"Escape\"&&mobile.matches&&sidebar.classList.contains(\"open\")&&!visibleDialog()){\n      sidebar.classList.remove(\"open\");\n      menu.focus();\n    }\n  });\n  updateNav();\n}\n\nfor(const key of keys){if(initial.payload&&Object.prototype.hasOwnProperty.call(initial.payload,key))nativeSet.call(localStorage,key,initial.payload[key]);else nativeRemove.call(localStorage,key)}\nfunction mark(){if(conflict)return;dirty=true;syncStatus();clearTimeout(timer);timer=setTimeout(flush,750)}\nStorage.prototype.setItem=function(k,v){const ret=nativeSet.call(this,k,v);if(this===localStorage&&keys.includes(String(k)))mark();return ret};\nStorage.prototype.removeItem=function(k){const ret=nativeRemove.call(this,k);if(this===localStorage&&keys.includes(String(k)))mark();return ret};\nasync function flush(){if(writing||!dirty||conflict||!navigator.onLine){syncStatus();return}writing=true;dirty=false;syncStatus();const payload={};for(const k of keys){const v=localStorage.getItem(k);if(v!==null)payload[k]=v}\ntry{const result=await api(\"POST\",{revision,payload});revision=result.revision;retryDelay=2000;connectionError=false;document.getElementById(\"cloud-warning\")?.remove()}catch(err){if(err.status===409){conflict=true;warn(\"Outra sessão alterou os dados. Atualize esta página antes de editar.\");alert(\"Os dados foram alterados em outro navegador. Atualize a página para evitar perder informações.\")}else{dirty=true;connectionError=true;warn(err.status===401?\"Sua sessão expirou. As alterações ainda não foram enviadas.\":\"Alterações pendentes. O sistema tentará enviá-las novamente.\")}}finally{writing=false;syncStatus();if(dirty&&!conflict&&navigator.onLine){timer=setTimeout(flush,retryDelay);retryDelay=Math.min(retryDelay*2,30000)}}}\nconst oldScript=document.createElement(\"script\");oldScript.src=\"/legacy-script.js?layout=identidade-visual\";oldScript.onerror=()=>warn(\"Não foi possível carregar a interface\");document.body.append(oldScript);\nlet polling=false,latestRevision=revision,reloading=false;\nfunction visibleDialog(){\n  return [...document.querySelectorAll(\"dialog[open], .md.show, .md.open, [aria-modal='true']\")]\n    .some(dialog=>dialog.getClientRects().length&&getComputedStyle(dialog).visibility===\"visible\");\n}\nconst editing=()=>dirty||writing||conflict||document.hidden||\n  [\"INPUT\",\"TEXTAREA\",\"SELECT\"].includes(document.activeElement?.tagName)||\n  document.activeElement?.isContentEditable||\n  visibleDialog();\nfunction refreshIfSafe(){\n  if(latestRevision<=revision||editing()||reloading)return;\n  reloading=true;\n  location.reload();\n}\nif(typeof EventSource!==\"undefined\"){\n  const updates=new EventSource(\"/api/legacy/events\");\n  updates.addEventListener(\"revision\",event=>{\n    const received=Number(event.data);\n    if(!Number.isSafeInteger(received)||received<0)return;\n    latestRevision=Math.max(latestRevision,received);\n    refreshIfSafe();\n  });\n}\ndocument.addEventListener(\"visibilitychange\",refreshIfSafe);\ndocument.addEventListener(\"focusout\",()=>setTimeout(refreshIfSafe,0));\nsetInterval(async()=>{\n  refreshIfSafe();\n  if(polling||editing()||reloading)return;\n  polling=true;\n  try{\n    const newest=await api(\"GET\",undefined,\"/api/legacy?only=revision\");\n    if(!pending()){connectionError=false;syncStatus()}\n    latestRevision=Math.max(latestRevision,newest.revision);\n    refreshIfSafe();\n  }catch(err){\n    if(err.status===401&&!editing())location.reload();\n    else{connectionError=true;syncStatus()}\n  }finally{\n    polling=false;\n  }\n},5000);\n\n})().catch(err=>{console.error(err);document.body.innerHTML='<div style=\"font:16px Arial;padding:35px\"><h2>Falha ao carregar o sistema</h2><p>Atualize a página e verifique o servidor.</p><a href=\"/\">Tentar novamente</a></div>'});";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function json(v,status=200,extra={}){return new Response(JSON.stringify(v),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...extra}});}
function cookie(r){let m=(r.headers.get("cookie")||"").match(/(?:^|;\s*)ci_session=([^;]+)/);return m?.[1]||"";}
async function authed(req){let t=cookie(req);if(!t)return false;return !!(await db("SELECT 1 FROM sessions WHERE token_hash=$1 AND expires>NOW()",[createHash("sha256").update(t).digest("hex")])).length;}
function okOrigin(req){let o=req.headers.get("origin");if(!o)return true;try{return new URL(o).host===new URL(req.url).host;}catch{return false;}}
function page(){return String.raw`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Coração & Imagens | Estoque e Inventário de TI</title>
<style>
:root{font-family:Arial,Helvetica,sans-serif;color:#243028;background:#f2f6f1}*{box-sizing:border-box}body{margin:0}.shell{display:flex;min-height:100vh}.side{width:235px;flex-shrink:0;background:#183d2a;color:white;padding:22px 14px}.brand{font-size:20px;font-weight:800;margin:8px 6px 28px}.brand small{display:block;color:#afdfb9;font-size:12px;margin-top:7px}.side button{width:100%;text-align:left;background:transparent;border:0;color:white;padding:13px 14px;border-radius:9px;cursor:pointer;margin:3px 0;font-size:15px}.side button.active,.side button:hover{background:#2f6642}main{padding:26px;flex:1;min-width:0;max-width:1450px}h1{margin:0 0 8px;font-size:27px}.muted{color:#6c7a70}.cards{display:grid;grid-template-columns:repeat(4,minmax(150px,1fr));gap:14px;margin:22px 0}.card,.panel{background:white;border:1px solid #dce7de;border-radius:13px;padding:17px;box-shadow:0 3px 12px #173a2310}.card strong{display:block;font-size:28px;color:#247b3b;margin-top:8px}.panel{margin-top:20px}h2{font-size:19px;margin:0 0 15px}.toolbar{display:flex;gap:9px;flex-wrap:wrap;margin-bottom:15px}button,.btn{padding:10px 14px;border:1px solid #bad3be;background:white;border-radius:9px;cursor:pointer;font-size:14px;color:#23422d}button.primary{background:#358a37;color:white;border-color:#358a37}button.danger{color:#b62937;border-color:#e7bec2}input,select{font:inherit;border:1px solid #cddad0;border-radius:8px;padding:10px;min-width:100px;max-width:100%}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:12px 9px;border-bottom:1px solid #edf1ed;text-align:left;vertical-align:middle}th{color:#617168;font-size:12px;text-transform:uppercase;letter-spacing:.4px}td button{padding:7px 9px;margin:2px}.wrap{overflow:auto}.tag{display:inline-block;border-radius:15px;padding:4px 8px;font-size:12px;background:#e4f5e7;color:#258139}.low{background:#fff0d9;color:#a86b09}.zero{background:#fce5e7;color:#ba2938}.formgrid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}.field label{font-size:12px;font-weight:bold;color:#52665a;display:block;margin-bottom:5px}.field input,.field select{width:100%}.dialog{position:fixed;inset:0;background:#07160db8;display:none;justify-content:center;align-items:center;padding:18px;z-index:9}.dialog.show{display:flex}.dialog .panel{max-width:630px;width:100%;max-height:90vh;overflow:auto;margin:0}.actions{display:flex;gap:8px;justify-content:flex-end;margin-top:18px}.notice{padding:10px 13px;background:#e4f5e7;border-radius:8px;margin:10px 0}.err{color:#ba2938}.hidden{display:none!important}.login{max-width:410px;margin:12vh auto}.login input{width:100%;margin:10px 0}.banner{background:#fff7df;border:1px solid #edd9a6;padding:12px;border-radius:9px;margin:13px 0}#toast{position:fixed;right:20px;bottom:20px;background:#173d2a;color:white;padding:14px;border-radius:9px;display:none;z-index:20}@media(max-width:800px){.shell{display:block}.side{width:auto;padding:12px;display:flex;gap:5px;flex-wrap:wrap}.brand{width:100%;margin-bottom:6px}.side button{width:auto;font-size:12px}main{padding:16px}.cards{grid-template-columns:repeat(2,1fr)}.formgrid{grid-template-columns:1fr}}
</style><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"><style id="ci-signin">:root{font-family:Inter,"Segoe UI",Arial,sans-serif}.login.panel{width:calc(100% - 32px);padding:clamp(20px,5vw,32px)}#login label{display:block;font-size:14px;font-weight:600;margin-top:18px}#login input,#login button{min-height:44px}#login button{width:100%;font:inherit}#login :focus-visible{outline:2px solid #347b17;outline-offset:2px}#loginerr:empty{margin:0}</style></head><body>
<div id="auth" class="login panel"><h1>Coração & Imagens</h1><p class="muted">Estoque e Inventário de TI · acesso protegido</p><form id="login"><label for="pwd">Senha administrativa</label><input type="password" id="pwd" autocomplete="current-password" required><button class="primary" type="submit">Entrar</button><p class="err" id="loginerr" role="status"></p></form></div>
<div id="app" class="shell hidden"><aside class="side"><div class="brand">Coração & Imagens<small>Gestão de Estoque e TI</small></div><button class="active" data-tab="dashboard">▣ Painel</button><button data-tab="products">▤ Produtos</button><button data-tab="moves">⇄ Movimentações</button><button data-tab="devices">▣ Inventário de TI</button><button data-tab="reports">▥ Relatórios e backup</button><button id="logout">Sair</button></aside>
<main><h1 id="heading">Painel de controle</h1><div class="muted" id="stamp">Última sincronização —</div><div id="dashboard"><div class="cards" id="stats"></div><div class="panel"><h2>Últimas movimentações</h2><div class="wrap" id="recent"></div></div></div>
<div id="products" class="hidden"><div class="toolbar"><button class="primary" id="addProduct">+ Cadastrar produto</button><input id="prodSearch" placeholder="Pesquisar toner, tinta, mouse..."></div><div class="panel wrap"><table><thead><tr><th>Produto</th><th>Categoria</th><th>Modelo/Cor</th><th>Impressora</th><th>Qtd.</th><th>Mín.</th><th>Situação</th><th>Ações</th></tr></thead><tbody id="productRows"></tbody></table></div></div>
<div id="moves" class="hidden"><div class="panel wrap"><table><thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th>Quantidade</th><th>Destino</th></tr></thead><tbody id="moveRows"></tbody></table></div></div>
<div id="devices" class="hidden"><div class="toolbar"><button class="primary" id="addDevice">+ Equipamento</button><button id="importCsv">Importar varredura CSV</button><input type="file" id="csv" accept=".csv,text/csv" class="hidden"><input id="devSearch" placeholder="Pesquisar IP ou equipamento"></div><div class="banner">Dispositivos exibem a situação da <b>última varredura</b>, não monitoramento ao vivo. Dados internos de hardware dependem de permissão Windows.</div><div class="panel wrap"><table><thead><tr><th>IP</th><th>Nome</th><th>Tipo</th><th>Fabricante / Modelo</th><th>Setor</th><th>RAM</th><th>Patrimônio</th><th>Ações</th></tr></thead><tbody id="deviceRows"></tbody></table></div></div>
<div id="reports" class="hidden"><div class="panel"><h2>Exportar e importar dados</h2><p class="muted">Faça backups periódicos antes de importar ou alterar o sistema.</p><div class="toolbar"><button id="backup">Baixar backup JSON</button><button id="exportP">Produtos CSV</button><button id="exportD">Inventário CSV</button><button id="exportM">Movimentações CSV</button><button id="importBackup">Importar backup JSON</button><input type="file" id="backupFile" accept=".json" class="hidden"></div><p class="muted">A importação de backup substitui os dados atuais, mediante confirmação. Exporte primeiro uma cópia.</p></div></div>
</main></div><div id="dialog" class="dialog"><div class="panel"><h2 id="dialogTitle"></h2><form id="editForm"><div id="editFields" class="formgrid"></div><div class="actions"><button type="button" id="cancel">Cancelar</button><button class="primary" type="submit">Salvar</button></div></form></div></div><div id="toast"></div>
<script>
let state={products:[],devices:[],moves:[]},tab='dashboard',mode='',editing=null;
const $=id=>document.getElementById(id),e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function notify(s){$('toast').textContent=s;$('toast').style.display='block';setTimeout(()=>$('toast').style.display='none',3500)}
async function api(path,method='GET',body){let r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});let j=await r.json();if(!r.ok)throw Error(j.error||'Erro na operação');return j}
async function load(){try{state=await api('data');$('auth').classList.add('hidden');$('app').classList.remove('hidden');render();$('stamp').textContent='Sincronizado: '+new Date().toLocaleTimeString('pt-BR')}catch(x){if(x.message.includes('Autenticação')){$('auth').classList.remove('hidden');$('app').classList.add('hidden')}}}
function show(t){tab=t;for(let x of ['dashboard','products','moves','devices','reports'])$(x).classList.toggle('hidden',x!==t);document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===t));$('heading').textContent=({dashboard:'Painel de controle',products:'Produtos em estoque',moves:'Histórico de movimentações',devices:'Inventário de TI',reports:'Relatórios e backups'})[t];render()}
function render(){let p=state.products||[],d=state.devices||[],m=state.moves||[];let cards=[['Produtos',p.length],['Unidades em estoque',p.reduce((a,x)=>a+Number(x.qty||0),0)],['Estoque baixo',p.filter(x=>x.qty>0&&x.qty<=x.min_qty).length],['Equipamentos',d.length]];$('stats').innerHTML=cards.map(x=>'<div class="card"><span>'+x[0]+'</span><strong>'+x[1]+'</strong></div>').join('');$('recent').innerHTML=moveTable(m.slice(0,8));$('moveRows').innerHTML=moveTable(m);let q=$('prodSearch').value.toLowerCase();$('productRows').innerHTML=p.filter(x=>JSON.stringify(x).toLowerCase().includes(q)).map(x=>'<tr><td><b>'+e(x.name)+'</b></td><td>'+e(x.kind)+'</td><td>'+e(x.model)+' '+e(x.color)+'</td><td>'+e(x.printer)+'</td><td>'+x.qty+'</td><td>'+x.min_qty+'</td><td><span class="tag '+(x.qty===0?'zero':x.qty<=x.min_qty?'low':'')+'">'+(x.qty===0?'Esgotado':x.qty<=x.min_qty?'Repor':'Normal')+'</span></td><td><button data-op="out" data-id="'+x.id+'">−</button><button data-op="in" data-id="'+x.id+'">+</button><button data-op="product" data-id="'+x.id+'">Editar</button></td></tr>').join('');let z=$('devSearch').value.toLowerCase();$('deviceRows').innerHTML=d.filter(x=>JSON.stringify(x).toLowerCase().includes(z)).map(x=>'<tr><td>'+e(x.ip)+'</td><td>'+e(x.name)+'</td><td>'+e(x.kind)+'</td><td>'+e(x.maker)+' '+e(x.model)+'</td><td>'+e(x.sector)+'</td><td>'+e(x.ram)+'</td><td>'+e(x.asset)+'</td><td><button data-op="device" data-id="'+x.id+'">Editar</button></td></tr>').join('')}
function moveTable(m){return '<table><tbody>'+m.map(x=>'<tr><td>'+new Date(x.created_at).toLocaleString('pt-BR')+'</td><td>'+e(x.product_name)+'</td><td>'+e(x.kind)+'</td><td>'+x.qty+'</td><td>'+e(x.destination)+'</td></tr>').join('')+'</tbody></table>'}
function fields(arr,obj={}){$('editFields').innerHTML=arr.map(([k,label,type,options])=>'<div class="field"><label>'+label+'</label>'+(type==='select'?'<select name="'+k+'">'+options.map(v=>'<option '+(String(obj[k]||'')===v?'selected':'')+'>'+e(v)+'</option>').join('')+'</select>':'<input name="'+k+'" type="'+(type||'text')+'" value="'+e(obj[k]??'')+'" '+(k==='name'||k==='ip'||k==='qty'?'required':'')+'>')+'</div>').join('')}
function dialog(title,action,id,obj={}){mode=action;editing=id;$('dialogTitle').textContent=title;let f=action==='product'?[['name','Nome'],['kind','Categoria','select',['Toner','Tinta','Mouse','Teclado','Mouse Pad']],['model','Modelo (opcional para mouse e teclado)'],['color','Cor (opcional)'],['printer','Impressora compatível'],['qty','Quantidade inicial','number'],['min_qty','Estoque mínimo','number']]:action==='device'?[['ip','Endereço IP'],['name','Nome na rede'],['kind','Tipo'],['maker','Fabricante'],['model','Modelo'],['sector','Setor'],['asset','Patrimônio'],['ram','Memória RAM'],['board_serial','Série da placa-mãe'],['monitor_serial','Série do monitor'],['supply','Suprimento compatível'],['last_seen','Última verificação']]:[['qty','Quantidade','number'],['destination',action==='out'?'Impressora/setor destino':'Origem (opcional)']];fields(f,action==='in'||action==='out'?{qty:1}:obj);$('dialog').classList.add('show')}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>show(b.dataset.tab));$('logout').onclick=async()=>{await api('logout','POST',{});location.reload()};$('login').onsubmit=async ev=>{ev.preventDefault();const loginButton=ev.currentTarget.querySelector('button[type=submit]');if(loginButton.disabled)return;loginButton.disabled=true;loginButton.textContent='Entrando…';$('loginerr').textContent='';try{await api('login','POST',{password:$('pwd').value});$('pwd').value='';location.reload()}catch(x){$('loginerr').textContent=x.message;loginButton.disabled=false;loginButton.textContent='Entrar';$('pwd').focus()}};$('addProduct').onclick=()=>dialog('Cadastrar produto','product',null);$('addDevice').onclick=()=>dialog('Cadastrar equipamento','device',null);$('cancel').onclick=()=>$('dialog').classList.remove('show');$('editForm').onsubmit=async ev=>{ev.preventDefault();let v=Object.fromEntries(new FormData(ev.target));if(v.qty!==undefined)v.qty=Number(v.qty);if(v.min_qty!==undefined)v.min_qty=Number(v.min_qty);try{await api(mode==='product'?'products':mode==='device'?'devices':'movement','POST',{...v,id:editing,action:mode});$('dialog').classList.remove('show');await load();notify('Salvo com sucesso')}catch(x){alert(x.message)}};document.body.addEventListener('click',ev=>{let b=ev.target.closest('[data-op]');if(!b)return;let op=b.dataset.op,id=Number(b.dataset.id),o=(op==='device'?state.devices:state.products).find(x=>x.id===id);dialog(op==='product'?'Editar produto':op==='device'?'Editar equipamento':op==='in'?'Entrada de estoque':'Retirada de estoque',op,id,o)});$('prodSearch').oninput=render;$('devSearch').oninput=render;
function dl(name,txt,mime='text/plain'){let a=document.createElement('a'),url=URL.createObjectURL(new Blob([txt],{type:mime}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function csv(objs){if(!objs.length)return '';let h=Object.keys(objs[0]);return [h.join(';'),...objs.map(o=>h.map(k=>'"'+String(o[k]??'').replace(/"/g,'""')+'"').join(';'))].join('\n')}
$('backup').onclick=async()=>dl('backup-coracao-imagens.json',JSON.stringify(await api('data'),null,2),'application/json');$('exportP').onclick=()=>dl('produtos.csv','\ufeff'+csv(state.products),'text/csv');$('exportD').onclick=()=>dl('inventario.csv','\ufeff'+csv(state.devices),'text/csv');$('exportM').onclick=()=>dl('movimentacoes.csv','\ufeff'+csv(state.moves),'text/csv');$('importBackup').onclick=()=>$('backupFile').click();$('backupFile').onchange=async ev=>{try{let data=JSON.parse(await ev.target.files[0].text());if(!confirm('Isto substituirá todos os dados atuais. Você fez backup?'))return;await api('restore','POST',data);await load();notify('Backup importado')}catch(x){alert(x.message)}};$('importCsv').onclick=()=>$('csv').click();
function parseCsv(t){let lines=t.replace(/^\ufeff/,'').split(/\r?\n/).filter(Boolean);if(!lines.length)return [];let sep=lines[0].includes(';')?';':',';function cells(s){let out=[],cur='',quoted=false;for(let i=0;i<s.length;i++){let c=s[i];if(c==='"'){if(quoted&&s[i+1]==='"'){cur+='"';i++}else quoted=!quoted}else if(c===sep&&!quoted){out.push(cur);cur=''}else cur+=c}out.push(cur);return out}let headers=cells(lines[0]);return lines.slice(1).map(l=>Object.fromEntries(cells(l).map((x,i)=>[headers[i],x])))}$('csv').onchange=async ev=>{try{let rows=parseCsv(await ev.target.files[0].text());let out=await api('import-csv','POST',{rows});await load();notify(out.count+' equipamentos importados')}catch(x){alert(x.message)}};load();setInterval(()=>{if(!$('app').classList.contains('hidden')&&!$('dialog').classList.contains('show'))load()},5000);
</script></body></html>`;}
const strings=['name','kind','model','color','printer','qty','min_qty'],deviceCols=['ip','name','kind','maker','model','sector','asset','ram','board_serial','monitor_serial','supply','last_seen'];
function num(v){let n=Number(v);if(!Number.isInteger(n)||n<0||n>1000000)throw Error("Quantidade inválida");return n;}
const registeredProductsIcon = '<path d="M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><rect x="9" y="2" width="6" height="5" rx="1"/><path d="M8 12h8m-8 5h8"/>';
const availableUnitsIcon = '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9m-4-15.75 8 4.5"/>';
function stockSummaryIconUrl(paths, color='#4d9d24') {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="'+color+'" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+paths+'</svg>';
  return 'url("data:image/svg+xml,'+encodeURIComponent(svg)+'")';
}
const stockSummaryIcons = `<style id="stock-summary-icons">
#sum > div:nth-child(-n+4)::before {
  content: "";
  background-position: center;
  background-repeat: no-repeat;
  background-size: 60%;
}
#sum > div:nth-child(1)::before { background-image: ${stockSummaryIconUrl(registeredProductsIcon)}; }
#sum > div:nth-child(2)::before { background-image: ${stockSummaryIconUrl(availableUnitsIcon)}; }
#sum > div:nth-child(3)::before { background-image: ${stockSummaryIconUrl('<path d="m12 3 10 17H2L12 3Zm0 6v4m0 3v.1"/>','#c77a12')}; }
#sum > div:nth-child(4)::before { background-image: ${stockSummaryIconUrl('<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>','#d63343')}; }
</style>`;
const sidebarIconPaths = new Map([
  ["dashboard", '<rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><rect x="14" y="14" width="7" height="7" rx="1.2"/>'],
  ["inventory", availableUnitsIcon],
  ["computers", '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-4 0h8"/>'],
  ["history", '<path d="M3 8h17m-4-4 4 4-4 4m5 4H4m4-4-4 4 4 4"/>'],
  ["reports", '<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10Zm0 0v7h7M8 17v-2m4 2v-4m4 4v-5"/>'],
]);
function renderSidebarIcons(html) {
  return html.replace(
    /(<button\b[^>]*\bdata-view="([^"]+)"[^>]*>\s*<span class="nav-ico")>[\s\S]*?<\/span>/g,
    (original, opening, view) => {
      const paths = sidebarIconPaths.get(view);
      if (!paths) return original;
      return opening+' aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false" style="vertical-align:top">'+paths+'</svg></span>';
    }
  );
}
const uiIconPaths = {
  ...Object.fromEntries(sidebarIconPaths),
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  minus:'<path d="M5 12h14"/>',
  right:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  incoming:'<path d="M19 5 5 19m0-8v8h8"/>',
  outgoing:'<path d="M5 19 19 5m-8 0h8v8"/>',
  table:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M10 9v11"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  backup:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  restore:'<path d="M3 11a9 9 0 1 1 2 7m-2-7V5m0 6h6m3-4v5l3 2"/>',
  printer:'<path d="M6 8V3h12v5M6 17H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6zM18 11h1"/>',
  edit:'<path d="m4 16-1 5 5-1L21 7l-4-4L4 16Zm10-10 4 4"/>',
  delete:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  warning:'<path d="m12 3 10 17H2L12 3Zm0 6v4m0 3v.1"/>',
  empty:'<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  toner:'<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 14h16M8 9h8M8 17h8"/>',
  ink:'<path d="M12 3c3 4 7 8 7 12a7 7 0 1 1-14 0c0-4 4-8 7-12Z"/>',
  keyboard:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 13h.1M10 13h.1M14 13h.1M18 13h.1M8 16h8"/>'
};
const interfaceIconRules = {
  dashboard:'[data-view="dashboard"] .nav-ico, button#switchCards, button[data-f="todos"]',
  inventory:'[data-view="inventory"] .nav-ico',
  computers:'[data-view="computers"] .nav-ico',
  history:'[data-view="history"] .nav-ico',
  reports:'[data-view="reports"] .nav-ico',
  menu:"#mobileMenu",
  plus:"#quickNew,#pcAdd,#add,button.ic.plus",
  minus:"button.ic.minus",
  right:"button.text-action[data-go]",
  incoming:'button[title="Registrar entrada"],.recent-row .recent-icon:not(.out)',
  outgoing:'button[title="Registrar saída"],.recent-row .recent-icon.out',
  table:"#switchTable,#pcExport,#csvStock,#csvHist",
  copy:"#expTxt,#xCopy",
  download:"#exp",
  upload:"#pcImport",
  backup:"#backup,#pcBackup",
  restore:"#restore",
  printer:"#monthly",
  edit:'button[onclick^="openEdit("],button[onclick^="editComputer("]',
  delete:'#eDel,#dYes,#pcDelete,button[onclick^="askDel("],button[onclick^="deleteComputer("]',
  close:"#eCancel,#dNo,#xClose,#moveCancel,#pcCancel",
  check:"#eSave,#moveSave,#pcSave",
  warning:'.attention-row .recent-icon:not(.out),button[data-f="repor"]',
  empty:".attention-row .recent-icon.out",
  toner:'button[data-f="Toner"]',
  ink:'button[data-f="Tinta"]',
  keyboard:'button[data-f="perifericos"]'
};
function mountInterfaceIcons(paths,rules){
  const entries=Object.entries(rules);
  const selector=Object.values(rules).join(",");
  function decorate(el){
    const match=entries.find(([,rule])=>el.matches(rule));
    if(!match)return;
    const [name]=match;
    if(el.querySelector(':scope > svg[data-ui-icon="'+name+'"]'))return;
    if(el.tagName==="BUTTON"){
      for(const child of [...el.childNodes]){
        if(child.nodeType===3){
          child.textContent=child.textContent
            .replace(/^\s*[☰＋+−▤▦]\s*/,"")
            .replace(/\s*→\s*$/,"");
        }else if(child.matches("svg,.btn-icon,.action-icon")){
          child.remove();
        }
      }
    }else el.replaceChildren();
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    for(const [key,value] of Object.entries({
      "viewBox":"0 0 24 24","fill":"none","stroke":"currentColor","stroke-width":"1.8",
      "stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true",
      "focusable":"false","data-ui-icon":name
    }))svg.setAttribute(key,value);
    svg.innerHTML=paths[name];
    if(name==="right")el.append(svg);
    else el.prepend(svg);
  }
  function scan(root){
    if(root.nodeType!==1)return;
    if(root.matches(selector))decorate(root);
    root.querySelectorAll(selector).forEach(decorate);
  }
  scan(document.body);
  new MutationObserver(records=>{
    for(const record of records){
      if(record.target.nodeType===1&&record.target.matches(selector))decorate(record.target);
      for(const node of record.addedNodes)scan(node);
    }
  }).observe(document.body,{childList:true,subtree:true});
}
const interfaceIconsScript = "\n;("+mountInterfaceIcons.toString()+")("+
  JSON.stringify(uiIconPaths)+","+JSON.stringify(interfaceIconRules)+");";
const interfaceIconsStyle = '<style id="interface-icons">'+
  '[data-ui-icon]{width:16px;height:16px;flex:none;vertical-align:middle;pointer-events:none}'+
  '.nav-ico [data-ui-icon],.recent-icon [data-ui-icon]{width:20px;height:20px}'+
  'button:has(>[data-ui-icon]){column-gap:.4em}'+
  'button.ic:has(>[data-ui-icon])::before,button.ic:has(>[data-ui-icon])::after{display:none}'+
  '</style>';
const revisionListeners = new Set();
const eventEncoder = new TextEncoder();
function revisionEvent(revision) {
  return eventEncoder.encode("event: revision\ndata: "+revision+"\n\n");
}
function streamLegacyRevisions(req) {
  if(revisionListeners.size>=200)return json({error:"Conexões de sincronização ocupadas"},503);
  let stop=()=>{};
  const body=new ReadableStream({
    start(controller){
      let closed=false;
      const send=chunk=>{
        if(closed)return;
        if(controller.desiredSize<=0){stop();return}
        controller.enqueue(chunk);
      };
      const listener=revision=>send(revisionEvent(revision));
      const heartbeat=setInterval(()=>send(eventEncoder.encode(": heartbeat\n\n")),5000);
      const checkSession=setInterval(async()=>{
        try{if(!(await authed(req)))stop()}catch{stop()}
      },60000);
      stop=()=>{
        if(closed)return;
        closed=true;
        revisionListeners.delete(listener);
        clearInterval(heartbeat);
        clearInterval(checkSession);
        req.signal.removeEventListener("abort",stop);
        try{controller.close()}catch{}
      };
      revisionListeners.add(listener);
      req.signal.addEventListener("abort",stop,{once:true});
      if(req.signal.aborted)stop();
      else{
        send(eventEncoder.encode(": connected\n\n"));
        db("SELECT revision FROM legacy_state WHERE id=1")
          .then(([row])=>listener(Number(row.revision)))
          .catch(stop);
      }
    },
    cancel(){stop()}
  },{highWaterMark:16});
  return new Response(body,{headers:{
    "Content-Type":"text/event-stream; charset=utf-8",
    "Cache-Control":"no-cache, no-transform"
  }});
}
function repairMovementControls(script) {
  return script
    // The browser's window.history is read-only. Keep stock movements in their own variable.
    .replace(/(?<![\w.$])history\b(?=\s*(?:=(?!=)|\.(?:length|slice|filter|map|forEach|unshift)\b|[),;]))/g,"stockMovementHistory")
    .replace(/\bn=Number\(i\.id\)(?=;return '<tr>)/g,"n=esc(JSON.stringify(i.id))")
    .replace(/((?:mov|openEdit|askDel|chgMin)\('\+)i\.id(\+')/g,"$1esc(JSON.stringify(i.id))$2")
    .replace(
      'function openMove(id,dir){var i=find(id);if(!i)return;',
      'function openMove(id,dir){var i=find(id);if(!i){toast("Produto não encontrado. Atualize a lista e tente novamente.",null,null,true);return;}'
    )
    .replace(
      '$("moveDestLabel").firstChild.textContent=dir<0?"Impressora de destino":"Origem do material";',
      'var label=$("moveDestLabel"),text=[...label.childNodes].find(function(node){return node.nodeType===3&&node.textContent.trim()});if(text)text.textContent="Item";else label.prepend("Item");'
    )
    .replace('$("moveProduct").textContent=nome(i)+" · Estoque atual: "+i.qtd;', '$("moveProduct").textContent="Estoque atual: "+i.qtd;')
    .replace('$("moveDest").placeholder=dir<0?"Ex.: Recepção":"Ex.: Compra / fornecedor";', '$("moveDest").removeAttribute("placeholder");$("moveDest").readOnly=true;')
    .replace('$("moveDest").value=dir<0?(i.imp||""):"";', 'var name=nome(i),model=String(i.mod||"").trim();$("moveDest").value=(name===i.tipo&&model&&model.toLowerCase()!==String(i.tipo).toLowerCase())?name+" · "+model:name;')
    .replace('d=$("moveDest").value.trim(),before=i.qtd;', 'd="",before=Number(i.qtd);')
    .replace(
      'var after=before+moveDir*q;',
      'var after=before+moveDir*q;if(!Number.isSafeInteger(before)||before<0||!Number.isSafeInteger(after)){$("moveErr").textContent="Saldo ou quantidade inválida.";return}'
    );
}
const STOCK_REPORT_JS = "function buildReport() {\n  const pdf = mkPDF(841.89,595.28);\n  const {W,H}=pdf;\n  const left=45, right=W-left, width=right-left;\n  const ink=[23,39,33], muted=[71,92,81], forest=[22,75,54];\n  const soft=[236,244,239], line=[213,224,217], white=[255,255,255];\n  const brandGreen=[126,179,49], brandRed=[197,39,52];\n  const source=typeof document===\"undefined\"?null:document.querySelector(\".logo img\")?.getAttribute(\"src\");\n  let logo=null;\n  if(/^data:image\\/jpeg;base64,\\/9j\\//i.test(source||\"\")){\n    try{logo=pdf.image(atob(source.slice(source.indexOf(\",\")+1)));}\n    catch{logo=null;}\n  }\n  function letterhead(top,height) {\n    if(logo!==null)pdf.draw(logo,left,top,height*4,height,false);\n    else pdf.text(\"Coração & Imagens\",left,top+height*.72,height*.34,\"F2\",forest);\n  }\n  function brandRule() {\n    pdf.rect(0,0,W*.77,4,brandGreen);\n    pdf.rect(W*.77,0,W*.23,4,brandRed);\n  }\n  const shades={\n    bad:{label:\"Esgotado\",ink:[151,43,53],bg:[250,230,233],rank:0},\n    warn:{label:\"Estoque baixo\",ink:[121,73,17],bg:[250,238,216],rank:1},\n    ok:{label:\"Em dia\",ink:forest,bg:[233,244,237],rank:2}\n  };\n  const number=new Intl.NumberFormat(\"pt-BR\");\n  const issued=new Intl.DateTimeFormat(\"pt-BR\",{\n    timeZone:\"America/Sao_Paulo\", dateStyle:\"short\", timeStyle:\"short\"\n  }).format(new Date());\n  const rows=items.map(item=>{\n    const saldo=Number(item.qtd)||0, minimo=Number(item.min)||0;\n    return {item,saldo,minimo,state:st({qtd:saldo,min:minimo})};\n  }).sort((a,b)=>shades[a.state].rank-shades[b.state].rank||\n    (a.saldo-a.minimo)-(b.saldo-b.minimo)||nome(a.item).localeCompare(nome(b.item),\"pt-BR\"));\n  const totals={units:0,warn:0,bad:0,ok:0};\n  for(const row of rows){totals.units+=row.saldo;totals[row.state]++;}\n  let y;\n  const restock = rows.filter(row=>row.state!==\"ok\");\n  const suggestion = row=>Math.max(0,row.minimo-row.saldo+1);\n  const totalRestock = restock.reduce((sum,row)=>sum+suggestion(row),0);\n  const categoryTotals = new Map();\n  for(const row of rows){\n    const label=String(row.item.tipo||\"Sem categoria\").trim()||\"Sem categoria\";\n    categoryTotals.set(label,(categoryTotals.get(label)||0)+row.saldo);\n  }\n  const rankedCategories=[...categoryTotals].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],\"pt-BR\"));\n  const categories=rankedCategories.length>4\n    ? [...rankedCategories.slice(0,3),[\"Outras categorias\",rankedCategories.slice(3).reduce((n,row)=>n+row[1],0)]]\n    : rankedCategories;\n\n  function detailPage() {\n    pdf.page();\n    brandRule();\n    letterhead(13,26);\n    pdf.text(\"Relatório de estoque  |  \"+issued,right,37,9,\"F1\",muted,\"r\");\n    pdf.line(left,49,right,49,line,.8);\n    y=70;\n  }\n\n  function executivePage() {\n    const panelTop=208, panelHeight=309, half=300, gap=20;\n    const xRight=left+half+gap, rightWidth=width-half-gap;\n    const blueGreen=[20,69,54], light=[222,240,228];\n    const panel=[247,250,248];\n    pdf.page();\n    brandRule();\n    letterhead(13,36);\n    pdf.text(\"POSIÇÃO DO ESTOQUE\",right,25,8.5,\"F2\",forest,\"r\");\n    pdf.text(issued,right,42,10,\"F1\",muted,\"r\");\n    pdf.rect(0,59,W,60,blueGreen);\n    pdf.text(\"Relatório de estoque\",left,88,27,\"F2\",white);\n    pdf.text(\"Suprimentos de TI  |  Toners, tintas e periféricos\",left,107,9.5,\"F1\",light);\n\n    const kpis=[\n      [\"Produtos cadastrados\",rows.length,ink],\n      [\"Unidades disponíveis\",totals.units,forest],\n      [\"Produtos para repor\",restock.length,shades.warn.ink],\n      [\"Unidades a repor\",totalRestock,shades.bad.ink]\n    ];\n    const kpiWidth=width/4;\n    kpis.forEach(([label,value,color],index)=>{\n      const x=left+index*kpiWidth;\n      if(index)pdf.line(x-18,142,x-18,180,line,.8);\n      const formatted=number.format(value);\n      const size=Math.min(30,30*(kpiWidth-31)/Math.max(1,pdf.tw(formatted,true,30)));\n      pdf.text(formatted,x,165,size,\"F2\",color);\n      pdf.text(label,x,184,9.5,\"F1\",muted);\n    });\n\n    pdf.rrect(left,panelTop,half,panelHeight,9,panel,line);\n    pdf.rrect(xRight,panelTop,rightWidth,panelHeight,9,white,line);\n    const inset=17, chartX=left+inset, chartW=half-2*inset;\n    pdf.text(\"Situação dos produtos\",chartX,panelTop+27,16,\"F2\",ink);\n    pdf.text(\"Distribuição por condição de estoque\",chartX,panelTop+44,9,\"F1\",muted);\n    const order=[\"ok\",\"warn\",\"bad\"];\n    const colors={ok:[74,133,48],warn:[197,125,45],bad:brandRed};\n    pdf.rrect(chartX,panelTop+61,chartW,13,4,line);\n    let last=chartX;\n    order.forEach(key=>{\n      const segment=rows.length?chartW*totals[key]/rows.length:0;\n      if(segment>0)pdf.rect(last,panelTop+61,segment,13,colors[key]);\n      last+=segment;\n    });\n    const proportional=rows.length?new Intl.NumberFormat(\"pt-BR\",{style:\"percent\"}):null;\n    order.forEach((key,index)=>{\n      const baseline=panelTop+97+index*20;\n      pdf.rrect(chartX,baseline-7,7,7,2,colors[key]);\n      pdf.text(shades[key].label,chartX+14,baseline,9.5,\"F1\",ink);\n      const count=number.format(totals[key]);\n      const share=proportional?proportional.format(totals[key]/rows.length):\"-\";\n      pdf.text(count,chartX+chartW-44,baseline,9.5,\"F2\",ink,\"r\");\n      pdf.text(share,chartX+chartW,baseline,9,\"F1\",muted,\"r\");\n    });\n\n    pdf.line(chartX,panelTop+151,chartX+chartW,panelTop+151,line,.7);\n    pdf.text(\"Unidades por categoria\",chartX,panelTop+174,12,\"F2\",ink);\n    const maximum=Math.max(1,...categories.map(entry=>entry[1]));\n    if(!categories.length)pdf.text(\"Nenhuma categoria cadastrada.\",chartX,panelTop+201,9.5,\"F1\",muted);\n    categories.forEach(([label,value],index)=>{\n      const baseline=panelTop+200+index*23, barX=chartX+105, barW=chartW-143;\n      pdf.text(fit(label,95,9),chartX,baseline,9,\"F1\",ink);\n      pdf.rrect(barX,baseline-7,barW,7,3,line);\n      if(value>0)pdf.rect(barX,baseline-7,barW*value/maximum,7,[51,130,94]);\n      pdf.text(number.format(value),chartX+chartW,baseline,9,\"F2\",ink,\"r\");\n    });\n\n    const contentX=xRight+inset, contentRight=right-inset, contentWidth=contentRight-contentX;\n    pdf.text(\"Reposição prioritária\",contentX,panelTop+27,16,\"F2\",ink);\n    pdf.text(\"Esgotados primeiro, seguidos dos itens com estoque baixo.\",contentX,panelTop+44,9,\"F1\",muted);\n    if(!restock.length){\n      pdf.rrect(contentX,panelTop+66,contentWidth,74,7,soft);\n      pdf.text(rows.length?\"Nenhum produto precisa de reposição.\":\"Nenhum item cadastrado no estoque.\",\n        contentX+15,panelTop+106,11,\"F2\",forest);\n      return;\n    }\n    const saldoX=contentRight-139, situationX=contentRight-119, reporX=contentRight-11;\n    pdf.rect(contentX,panelTop+63,contentWidth,25,blueGreen);\n    pdf.text(\"Item\",contentX+10,panelTop+79,9,\"F2\",white);\n    pdf.text(\"Saldo\",saldoX,panelTop+79,9,\"F2\",white,\"r\");\n    pdf.text(\"Situação\",situationX,panelTop+79,9,\"F2\",white);\n    pdf.text(\"Repor\",reporX,panelTop+79,9,\"F2\",white,\"r\");\n    restock.slice(0,5).forEach((row,index)=>{\n      const top=panelTop+88+index*30, tone=shades[row.state];\n      if(index%2===0)pdf.rect(contentX,top,contentWidth,30,panel);\n      pdf.rect(contentX,top,2,30,colors[row.state]);\n      const label=nome(row.item);\n      pdf.text(fit(label,saldoX-contentX-53,9.5,true),contentX+10,top+18,9.5,\"F2\",ink);\n      pdf.text(number.format(row.saldo),saldoX,top+18,9.5,\"F2\",tone.ink,\"r\");\n      pdf.text(tone.label,situationX,top+18,8.5,\"F1\",tone.ink);\n      pdf.text(\"Sim\",reporX,top+18,10,\"F2\",tone.ink,\"r\");\n      pdf.line(contentX,top+30,contentRight,top+30,line,.45);\n    });\n    const shown=Math.min(5,restock.length);\n    const more=restock.length-shown;\n    const foot=more\n      ? \"+\"+number.format(more)+\" produto(s) para repor no inventário detalhado.\"\n      : \"O inventário detalhado começa na página seguinte.\";\n    pdf.text(foot,contentX,panelTop+108+shown*30,8.5,\"F1\",muted);\n  }\n\n  function fit(value,space,size,bold=false) {\n    const input=String(value??\"\").replace(/\\s+/g,\" \").trim()||\"-\";\n    if(pdf.tw(input,bold,size)<=space)return input;\n    let end=Math.min(input.length,Math.ceil(space/size*6));\n    while(end>1&&pdf.tw(input.slice(0,end)+\"...\",bold,size)>space)end--;\n    return input.slice(0,end).trimEnd()+\"...\";\n  }\n\n  function wrap(value, space, bold=false) {\n    let rest=String(value??\"\").replace(/\\s+/g,\" \").trim()||\"-\";\n    const lines=[];\n    while(rest&&lines.length<3){\n      if(pdf.tw(rest,bold,9.5)<=space){lines.push(rest);break;}\n      const suffix=lines.length===2?\"...\":\"\";\n      let end=Math.min(rest.length,Math.ceil(space/9.5*6));\n      while(end>1&&pdf.tw(rest.slice(0,end)+suffix,bold,9.5)>space)end--;\n      const boundary=rest.lastIndexOf(\" \",end);\n      if(boundary>0&&lines.length<2)end=boundary;\n      lines.push(rest.slice(0,end).trimEnd()+suffix);\n      rest=rest.slice(end).trimStart();\n    }\n    return lines;\n  }\n\n  const columns=[\n    [\"Categoria\",68],[\"Item / modelo\",164],[\"Impressora compatível\",143],[\"Cor\",82],\n    [\"Saldo\",53,\"r\"],[\"Mínimo\",53,\"r\"],[\"Repor\",63,\"r\"],[\"Situação\",width-626]\n  ];\n  // O inventário do PDF é separado por classes, sem mudar a ordem do estoque na aplicação.\n  const groupOf = item => {\n    const kind=String(item.tipo||\"\").trim().toLowerCase();\n    if(kind===\"toner\"||kind===\"toners\")return \"Toners\";\n    if(kind===\"tinta\"||kind===\"tintas\")return \"Tintas\";\n    if(kind===\"mouse\"||kind===\"teclado\"||kind===\"mouses\"||kind===\"teclados\"||kind===\"mouse pad\"||kind===\"mousepad\")return \"Mouse, Teclado e Mouse Pad\";\n    return \"Outros produtos\";\n  };\n  const groups=[\"Toners\",\"Tintas\",\"Mouse, Teclado e Mouse Pad\",\"Outros produtos\"]\n    .map(name=>({name,lines:rows.filter(row=>groupOf(row.item)===name)}))\n    .filter(group=>group.lines.length>0);\n  function header(name,continued){\n    pdf.text(continued?name+\" (continuação)\":name,left,y+13,16,\"F2\",ink);\n    y+=25;\n    pdf.rect(left,y,width,26,forest);\n    let x=left;\n    for(const [label,size,align] of columns){\n      pdf.text(label,align===\"r\"?x+size-10:x+10,y+17,9,\"F2\",white,align);\n      x+=size;\n    }\n    y+=26;\n  }\n  executivePage();\n  if(rows.length){\n    detailPage();\n    pdf.text(\"Inventário detalhado por categoria\",left,y+12,16,\"F2\",ink);\n    pdf.text(\"Itens com reposição prioritária aparecem primeiro em cada classe.\",right,y+11,8,\"F1\",muted,\"r\");\n    y+=29;\n    groups.forEach((group,g)=>{\n      if(g>0)y+=13;\n      if(y+92>H-67)detailPage();\n      header(group.name,false);\n      group.lines.forEach(({item,saldo,minimo,state},i)=>{\n        const tone=shades[state];\n        const values=[item.tipo,item.mod||nome(item),item.imp,item.cor,number.format(saldo),\n          number.format(minimo),state===\"ok\"?\"Não\":\"Sim\"];\n        const text=values.map((value,j)=>wrap(value,columns[j][1]-20,j===1||j===4||j===6));\n        const height=Math.max(29,15+10.5*Math.max(...text.map(cell=>cell.length)));\n        if(y+height>H-67){detailPage();header(group.name,true);}\n        if(i%2===1)pdf.rect(left,y,width,height,[249,251,249]);\n        let x=left;\n        columns.forEach(([,size,align],j)=>{\n          if(j===7){\n            const badge=pdf.tw(tone.label,true,8.5)+18;\n            pdf.rrect(x+10,y+(height-16)/2,badge,16,5,tone.bg);\n            pdf.text(tone.label,x+19,y+height/2+3,8.5,\"F2\",tone.ink);\n          }else{\n            const font=j===1||j===4||j===6?\"F2\":\"F1\";\n            const color=(j===4||j===6)&&state!==\"ok\"?tone.ink:ink;\n            const baseline=y+(height-(text[j].length-1)*10.5)/2+3;\n            text[j].forEach((part,k)=>pdf.text(part,align===\"r\"?x+size-10:x+10,\n              baseline+k*10.5,9.5,font,color,align));\n          }\n          x+=size;\n        });\n        pdf.line(left,y+height,right,y+height,line,.42);\n        y+=height;\n      });\n    });\n  }\n\n  const pages=pdf.pages();\n  for(let i=0;i<pages;i++){\n    pdf.at(i);\n    pdf.line(left,H-50,right,H-50,line,.7);\n    pdf.text(\"Repor Sim = precisa repor; Não = estoque em dia.\",\n      left,H-31,8.3,\"F1\",muted);\n    pdf.text(\"Página \"+(i+1)+\" de \"+pages,right,H-31,8.3,\"F2\",forest,\"r\");\n  }\n  return pdf.build();\n}";
function refreshStockPdf(script) {
  return script
    .replace(/function\s+mkPDF\s*\(\s*\)\s*\{\s*var\s+W\s*=\s*595\.28\s*,\s*H\s*=\s*841\.89\s*,/, "function mkPDF(W=595.28,H=841.89){var ")
    .replace(/\bfunction\s+buildReport\s*\(\s*\)\s*\{[\s\S]*?(?=\bfunction\s+savePdf\s*\()/,()=>STOCK_REPORT_JS+"\n")
    .replace('var bytes=buildReport(),iso=new Date().toISOString().slice(0,10);', 'var bytes=buildReport(),iso=new Date().toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}).replace(/\\//g,"-");')
    .replace('"estoque-coracao-e-imagens-"+iso+".pdf"','"Controle de Estoque CI - "+iso+".pdf"');
}
async function verifyStockPdf() {
  const [asset]=await db("SELECT string_agg(body,'' ORDER BY part) AS js FROM site_asset_chunks WHERE asset='js'");
  const live=refreshStockPdf(repairMovementControls(asset.js));
  if(!live.includes(STOCK_REPORT_JS)||!/\$\(["']exp["']\)\.onclick\s*=\s*exportPdf\b/.test(live)){
    throw new Error("O botão de exportação não está ligado ao relatório atualizado");
  }
  const engineStart=live.indexOf("var HW=");
  const reportStart=live.indexOf(STOCK_REPORT_JS);
  if(engineStart<0||engineStart>=reportStart)throw new Error("Renderizador do PDF indisponível");
  const [markup]=await db("SELECT string_agg(body,'' ORDER BY part) AS html FROM site_asset_chunks WHERE asset='html'");
  const logo=markup.html.match(/class="logo"[^>]*>\s*<img\b[^>]*\bsrc="(data:image\/jpeg;base64,[^"]+)"/i)?.[1];
  if(!logo)throw new Error("Logotipo da empresa não encontrado na interface");
  const document={querySelector:()=>({getAttribute:()=>logo})};
  const render=new Function("items","st","nome","document",live.slice(engineStart,reportStart)+STOCK_REPORT_JS+"\nreturn buildReport()");
  const pdf=Buffer.from(render([{tipo:"Toner",mod:"ITEM DE TESTE",cor:"Amarelo",qtd:0,min:1},{tipo:"Mouse Pad",mod:"Mouse Pad",qtd:5,min:2}],()=> "bad",i=>i.mod,document));
  if(!pdf.subarray(0,5).equals(Buffer.from("%PDF-"))||
     !pdf.includes(Buffer.from("Reposição prioritária","latin1"))||
     !pdf.includes(Buffer.from("/MediaBox[0 0 841.89 595.28]","latin1"))||
     !pdf.includes(Buffer.from("Relatório de estoque","latin1"))||
     !pdf.includes(Buffer.from("Inventário detalhado","latin1"))||
     !pdf.includes(Buffer.from("Toners","latin1"))||
     !pdf.includes(Buffer.from("Mouse, Teclado e Mouse Pad","latin1"))||
     !pdf.includes(Buffer.from("ITEM DE TESTE","latin1"))||
     !pdf.includes(Buffer.from("Amarelo","latin1"))||
     !pdf.includes(Buffer.from("Repor","latin1"))||
     !pdf.includes(Buffer.from("Sim","latin1"))||
     !pdf.includes(Buffer.from(logo.split(",")[1],"base64"))||
     !pdf.includes(Buffer.from("/Im1 Do Q","latin1"))){
    throw new Error("O PDF gerado não corresponde ao relatório atualizado");
  }
}
async function handler(req){
 const url=new URL(req.url),p=url.pathname;
 if(p==="/health")return json({ok:true});
 if(p==="/favicon.ico")return new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="13" fill="#226d37"/><path d="M32 50C16 39 11 32 11 23c0-12 14-16 21-6 7-10 21-6 21 6 0 9-5 16-21 27Z" fill="#fff"/></svg>',{headers:{"Content-Type":"image/svg+xml","Cache-Control":"public, max-age=86400"}});

 if(p==="/"&&await authed(req)){
  const parts=await db("SELECT asset,COUNT(*)::int AS total,string_agg(body,'' ORDER BY part) AS content FROM site_asset_chunks WHERE asset='html' GROUP BY asset");
  if(parts.length&&parts[0].total===5)return new Response(parts[0].content.replace('src="/compat-boot.js"','src="/compat-boot.js?layout=identidade-visual"').replace(/<div\b[^>]*\bclass="brand-mark"[^>]*>[\s\S]*?<\/div>/i,"").replace("</head>",stockSummaryIcons+interfaceIconsStyle+"<style id=\"ci-sidebar-brand\">.sidebar .side-brand{justify-content:center;text-align:center}</style>"+"<style id=\"ci-usability\">\n.ci-skip{position:fixed;left:12px;top:12px;z-index:100000;padding:.7rem 1rem;background:#26372a;color:white;border-radius:8px;transform:translateY(-200%)}\n.ci-skip:focus{transform:none}\n:where(a,button,input,select,textarea,[tabindex]):focus-visible{outline:2px solid #347b17;outline-offset:3px}\n.ci-sync{display:flex;gap:8px;align-items:center;min-height:24px}\n.ci-sync:before{content:\"\";width:8px;height:8px;flex:none;border-radius:50%;background:#408c29}\n.ci-sync[data-state=pending]:before,.mobile-bar .online-dot[data-state=pending]{background:#b57416}\n.ci-sync[data-state=error]:before,.mobile-bar .online-dot[data-state=error]{background:#d63343}\n.ci-signout{margin-top:8px;width:100%;min-height:36px}\n.ov .md{max-height:calc(100dvh - 32px);overflow-y:auto}\n@media(max-width:760px){#mobileMenu,.ci-signout{min-height:44px;min-width:44px}}\n@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}\n</style>"+"</head>"),{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Frame-Options":"DENY"}});
  return new Response("Arquivos do site incompletos.",{status:503});
 }
 if((p==="/legacy-script.js"||p==="/compat-boot.js")&&req.method==="GET"){
  if(!(await authed(req)))return new Response("Não autorizado",{status:401});
  if(p==="/compat-boot.js")return new Response(COMPAT_BOOT+interfaceIconsScript,{headers:{"Content-Type":"application/javascript; charset=utf-8","Cache-Control":"no-store"}});
  const parts=await db("SELECT COUNT(*)::int AS total,string_agg(body,'' ORDER BY part) AS content FROM site_asset_chunks WHERE asset='js'");
  if(parts[0]?.total!==2)return new Response("Script incompleto",{status:503});
  return new Response(refreshStockPdf(repairMovementControls(parts[0].content)),{headers:{"Content-Type":"application/javascript; charset=utf-8","Cache-Control":"no-store"}});
 }
 if(p==="/api/legacy/events"&&req.method==="GET"){
  if(!(await authed(req)))return json({error:"Autenticação necessária"},401);
  return streamLegacyRevisions(req);
 }
 if(p==="/api/legacy"&&req.method==="GET"){
  if(!(await authed(req)))return json({error:"Autenticação necessária"},401);
  if(url.searchParams.get("only")==="revision"){
   const [row]=await db("SELECT revision FROM legacy_state WHERE id=1");
   return json({revision:Number(row.revision)});
  }
  const row=(await db("SELECT revision,payload FROM legacy_state WHERE id=1"))[0];
  return json({revision:Number(row.revision),payload:row.payload||null});
 }
 if(p==="/api/legacy"&&req.method==="POST"){
  if(!(await authed(req)))return json({error:"Autenticação necessária"},401);
  if(!okOrigin(req))return json({error:"Origem inválida"},403);
  const b=await req.json(),data=b.payload,keys=["estoque-coracao-imagem","estoque-coracao-imagem-historico-v2","coracao-imagens-inventario-computadores-v1","coracao-imagens-selecao-inventario-ti-v2"];
  if(!Number.isInteger(b.revision)||!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).some(k=>!keys.includes(k))||JSON.stringify(data).length>3000000)return json({error:"Dados inválidos"},400);
  for(const [k,v] of Object.entries(data)){if(typeof v!=="string")return json({error:"Formato inválido"},400);if(k!==keys[3])try{JSON.parse(v)}catch{return json({error:"JSON inválido"},400)}}
  const c=await pool.connect();
  try{
   await c.query("BEGIN");
   const row=(await c.query("SELECT revision,payload FROM legacy_state WHERE id=1 FOR UPDATE")).rows[0];
   if(!row||Number(row.revision)!==b.revision){await c.query("ROLLBACK");return json({error:"Outra sessão alterou os dados. Recarregue a página antes de editar."},409);}
   const payload=JSON.stringify(data);
   if(JSON.stringify(row.payload||{})===payload){await c.query("COMMIT");return json({revision:Number(row.revision)});}
   await c.query("INSERT INTO legacy_state_history(revision,payload) VALUES($1,$2::jsonb)",[row.revision,JSON.stringify(row.payload)]);
   const updated=(await c.query("UPDATE legacy_state SET payload=$1::jsonb,revision=revision+1 WHERE id=1 RETURNING revision",[payload])).rows[0];
   await c.query("DELETE FROM legacy_state_history WHERE id NOT IN (SELECT id FROM legacy_state_history ORDER BY id DESC LIMIT 100)");
   await c.query("COMMIT");
   const revision=Number(updated.revision);
   for(const notify of revisionListeners)notify(revision);
   return json({revision});
  }catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}
 }
 if(p==="/")return new Response(page().replace(new RegExp(String.fromCharCode(92)+String.fromCharCode(92)+"u([0-9a-fA-F]{4})","g"),(_,hex)=>String.fromCharCode(parseInt(hex,16))),{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Frame-Options":"DENY","Content-Security-Policy":"frame-ancestors 'none'"}});
 if(!p.startsWith("/api/"))return new Response("Não encontrado",{status:404});
 if(req.method!=="GET"&&!okOrigin(req))return json({error:"Origem inválida"},403);
 if(p==="/api/login"&&req.method==="POST"){
  if(!admin)return json({error:"Acesso ainda não configurado"},503);
  let ip=req.headers.get("x-forwarded-for")||"local",now=Date.now(),f=fail.get(ip)||{n:0,until:0};if(f.until>now)return json({error:"Tente novamente em alguns minutos"},429);
  let body=await req.json(),a=Buffer.from(String(body.password||"")),b=Buffer.from(admin);
  if(a.length!==b.length||!timingSafeEqual(a,b)){f.n++;if(f.n>7){f.until=now+900000;f.n=0}fail.set(ip,f);return json({error:"Senha incorreta"},401);}
  fail.delete(ip);let t=randomBytes(32).toString("hex");await db("INSERT INTO sessions(token_hash,expires) VALUES($1,NOW()+INTERVAL '7 days')",[createHash("sha256").update(t).digest("hex")]);return json({ok:true},200,{"Set-Cookie":"ci_session="+t+"; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800"});
 }
 if(!(await authed(req)))return json({error:"Autenticação necessária"},401);
 if(p==="/api/logout"&&req.method==="POST"){await db("DELETE FROM sessions WHERE token_hash=$1",[createHash("sha256").update(cookie(req)).digest("hex")]);return json({ok:true},200,{"Set-Cookie":"ci_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0"});}
 if(p==="/api/data"&&req.method==="GET")return json({products:await db("SELECT * FROM products ORDER BY name"),devices:await db("SELECT * FROM devices ORDER BY ip"),moves:await db("SELECT * FROM moves ORDER BY created_at DESC LIMIT 5000")});
 if(p==="/api/products"&&req.method==="POST"){let b=await req.json();if(!b.name?.trim())throw Error("Nome obrigatório");let q=num(b.qty),mn=num(b.min_qty);let values=[b.name,b.kind||"Toner",b.model||"",b.color||"",b.printer||"",q,mn];if(b.id)await db("UPDATE products SET name=$1,kind=$2,model=$3,color=$4,printer=$5,qty=$6,min_qty=$7 WHERE id=$8",[...values,b.id]);else await db("INSERT INTO products(name,kind,model,color,printer,qty,min_qty) VALUES($1,$2,$3,$4,$5,$6,$7)",values);return json({ok:true});}
 if(p==="/api/devices"&&req.method==="POST"){let b=await req.json();if(!b.ip?.trim())throw Error("IP obrigatório");let values=deviceCols.map(k=>String(b[k]??""));if(b.id){await db("UPDATE devices SET "+deviceCols.map((k,i)=>k+"=$"+(i+1)).join(",")+" WHERE id=$13",[...values,b.id]);}else{await db("INSERT INTO devices("+deviceCols.join(",")+") VALUES("+deviceCols.map((_,i)=>"$"+(i+1)).join(",")+") ON CONFLICT(ip) DO UPDATE SET "+deviceCols.slice(1).map(k=>k+"=EXCLUDED."+k).join(","),values)}return json({ok:true});}
 if(p==="/api/movement"&&req.method==="POST"){let b=await req.json(),n=num(b.qty);if(n<1)throw Error("Quantidade deve ser maior que zero");let c=await pool.connect();try{await c.query("BEGIN");let r=await c.query("SELECT * FROM products WHERE id=$1 FOR UPDATE",[b.id]);if(!r.rows.length)throw Error("Produto não encontrado");let x=r.rows[0],next=x.qty+(b.action==="in"?n:-n);if(next<0)throw Error("Estoque insuficiente");await c.query("UPDATE products SET qty=$1 WHERE id=$2",[next,b.id]);await c.query("INSERT INTO moves(product_id,product_name,kind,qty,destination) VALUES($1,$2,$3,$4,$5)",[b.id,x.name,b.action==="in"?"Entrada":"Saída",n,b.destination||""]);await c.query("COMMIT")}catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}return json({ok:true});}
 if(p==="/api/import-csv"&&req.method==="POST"){let b=await req.json(),rows=b.rows;if(!Array.isArray(rows)||rows.length>500)throw Error("Arquivo inválido");let n=0;for(let r of rows){let get=(...k)=>{for(let a of k){let key=Object.keys(r).find(x=>x.toLowerCase().replace(/[^a-z0-9]/g,"")===a.toLowerCase().replace(/[^a-z0-9]/g,""));if(key&&r[key])return String(r[key]);}return ""};let ip=get("ip","enderecoip","endereçoip");if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip))continue;let name=get("nome","hostname","computador"),kind=get("tipo","classificacao","categoria"),model=get("modelo"),maker=get("fabricante");await db("INSERT INTO devices(ip,name,kind,model,maker,last_seen) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(ip) DO UPDATE SET name=COALESCE(NULLIF(EXCLUDED.name,''),devices.name),kind=COALESCE(NULLIF(EXCLUDED.kind,''),devices.kind),model=COALESCE(NULLIF(EXCLUDED.model,''),devices.model),maker=COALESCE(NULLIF(EXCLUDED.maker,''),devices.maker),last_seen=EXCLUDED.last_seen",[ip,name,kind||"Não identificado",model,maker,new Date().toISOString()]);n++}return json({count:n});}
 if(p==="/api/restore"&&req.method==="POST"){let b=await req.json();if(!Array.isArray(b.products)||!Array.isArray(b.devices)||!Array.isArray(b.moves))throw Error("Formato de backup inválido");if(b.products.length>20000||b.devices.length>20000||b.moves.length>100000)throw Error("Arquivo muito grande");let c=await pool.connect();try{await c.query("BEGIN");await c.query("DELETE FROM moves");await c.query("DELETE FROM products");await c.query("DELETE FROM devices");for(let x of b.products){await c.query("INSERT INTO products(name,kind,model,color,printer,qty,min_qty) VALUES($1,$2,$3,$4,$5,$6,$7)",[x.name||"Produto",x.kind||"Toner",x.model||"",x.color||"",x.printer||"",num(x.qty||0),num(x.min_qty||0)])}for(let x of b.devices){await c.query("INSERT INTO devices("+deviceCols.join(",")+") VALUES("+deviceCols.map((_,i)=>"$"+(i+1)).join(",")+") ON CONFLICT(ip) DO NOTHING",deviceCols.map(k=>String(x[k]??"")))}for(let x of b.moves){await c.query("INSERT INTO moves(product_name,kind,qty,destination,created_at) VALUES($1,$2,$3,$4,$5)",[x.product_name||"",x.kind||"",num(x.qty||0),x.destination||"",x.created_at||new Date().toISOString()])}await c.query("COMMIT")}catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}return json({ok:true});}
 return json({error:"Rota não encontrada"},404);
}
try {
  await verifyStockPdf();
  console.info("EXPORT_PDF_OK: relatório gerado com o logotipo da empresa e dados de teste");
} catch(error) {
  console.warn("EXPORT_PDF_ERROR: "+error.message);
}
Bun.serve({idleTimeout:30,port:Number(Bun.env.PORT||3000),fetch:async req=>{try{return await handler(req)}catch(e){console.error(e);return json({error:String(e.message||"Erro interno")},400)}}});
