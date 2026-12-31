(()=>{
  const W="https://gw-webops-control.doremusheller.workers.dev";
  const P=[["shag","shag.html","Shag Fantastiq","Bass player · fictional profile",""],["bo","bo.html","Bodacious Scraggleton XIII","Guitarist · fictional profile",""],["luna","luna.html","Luna Voce","Vocalist · fictional profile",""],["djastro","djastro.html","DJ Astrognome","Turntablist · fictional profile",""],["drummakaan","drummakaan.html","Drumma Kaan","Drummer · fictional profile",""],["gary","gary.html","Gary","Road manager · fictional profile",""]];
  const $=x=>document.getElementById(x);
  const E=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let s=P[0],p=null,rec,blob,proposalSequence=0;
  const log=()=>{try{return JSON.parse(localStorage.gwWebOpsLog||"[]")}catch{return[]}};
  const save=x=>localStorage.gwWebOpsLog=JSON.stringify(x);
  const msg=x=>$("voiceStatus").textContent=x;

  const busyLines=[
    ["CMS Tech is preparing the preview.","Reading the current page and preserving everything you did not ask to change."],
    ["Applying your instructions.","Building the proposed revision without touching the published site."],
    ["Polishing the visual treatment.","Image and layout work may take a moment. The preview is still in progress."],
  ];
  let busyTimer=null,busyStep=0;
  function busy(on, visual=false){
    const overlay=$("busyOverlay");
    if(!on){clearInterval(busyTimer);busyTimer=null;overlay.hidden=true;return}
    busyStep=0;
    const write=()=>{const line=busyLines[busyStep++%busyLines.length];$("busyTitle").textContent=line[0];$("busyDetail").textContent=visual&&busyStep===1?"Preparing a visual revision. This can take a little longer, but your original page remains safe.":line[1]};
    write();overlay.hidden=false;busyTimer=setInterval(write,4200);
  }

  function audit(){
    const a=log();
    $("auditRows").innerHTML=a.length?a.map(x=>"<div class=ops-audit-row><b>"+E(x.page)+" · "+E(x.state)+"</b><small>"+E(x.time)+" · "+E(x.instruction)+"</small></div>").join(""):"<div class=ops-audit-row><b>No preview history yet</b><small>Generated visual previews will appear here.</small></div>";
  }

  function discard(){
    proposalSequence++;
    if(blob)URL.revokeObjectURL(blob);
    blob=null;p=null;
    $("proposal").hidden=true;
    $("proposedButton").disabled=true;
  }

  function previewDocument(content){
    // Use the source page's original directory for image and stylesheet URLs
    // when rendering the Worker-generated HTML in an iframe srcdoc document.
    if(typeof content!=="string"||!content.trim())throw Error("The preview service returned no HTML.");
    let html=content.trim().replace(/^\`\`\`(?:html)?\s*/i,"").replace(/\s*\`\`\`$/,"");
    if(!/<html(?:\s|>)/i.test(html)||!/<body(?:\s|>)/i.test(html))throw Error("The preview service returned an incomplete page. No preview was applied.");
    html=html.replace(/<base\s+[^>]*>/gi,"");
    html=html.replace(/<head([^>]*)>/i,'<head$1><base href="https://www.cmstech.ai/gw-webops/bandsite/">');
    return html;
  }

  function workerHtml(result){
    const value=result?.content??result?.html??result?.document;
    if(typeof value!=="string")throw Error("The preview service did not return an HTML document. Check the Worker response.");
    return value;
  }

  function mode(m){
    const q=m==="proposed"&&p&&p.target===s[0];
    $("baselineButton").classList.toggle("active",!q);
    $("proposedButton").classList.toggle("active",!!q);
    // A full-page overlay hid the actual changed page. Keep the preview
    // unobstructed; the small note above the frame communicates its state.
    $("proposalOverlay").hidden=true;
    $("previewNote").textContent=q?"PROPOSED · AI-generated change preview; not published.":"CURRENT · Original fictional test page.";
    if(q){
      const html=previewDocument(p.content);
      // srcdoc takes precedence over src and resolves relative resources using
      // the explicit base URL inserted into the proposed HTML.
      $("pagePreview").removeAttribute("src");
      $("pagePreview").srcdoc=html;
      if(blob)URL.revokeObjectURL(blob);
      blob=URL.createObjectURL(new Blob([html],{type:"text/html"}));
      $("openPage").href=blob;
      $("openPage").onclick=null;
      $("openPage").textContent="Open proposed page ↗";
    }else {
      $("pagePreview").removeAttribute("srcdoc");
      $("pagePreview").src="bandsite/"+s[1]+"?v=20261230a";
      $("openPage").href="bandsite/"+s[1];
      $("openPage").onclick=null;
      $("openPage").textContent="Open original page ↗";
    }
  }

  function select(id){
    s=P.find(x=>x[0]===id)||P[0];
    discard();
    $("workspaceTitle").textContent=s[2]+" · "+s[1];
    $("sourcePath").textContent="/gw-webops/bandsite/"+s[1];
    $("openPage").href="bandsite/"+s[1];
    $("pageCards").querySelectorAll(".ops-page").forEach(x=>{const active=x.dataset.id===s[0];x.classList.toggle("active",active);x.setAttribute("aria-pressed",String(active));});
    mode("current");
  }

  async function api(route,data){
    let r;
    try{
      r=await fetch(W+route,{method:"POST",credentials:"omit",headers:{"content-type":"application/json"},body:JSON.stringify(data)});
    }catch{
      throw Error("The public preview service is unavailable right now. Please try again shortly.");
    }
    const j=await r.json().catch(()=>({}));
    if(!r.ok)throw Error(j.error||"Secure author request failed.");
    return j;
  }

  async function propose(){
    
    const i=$("instruction").value.trim();
    if(!i)return $("instruction").focus();
    const targetAtStart=s;
    const requestId=++proposalSequence;
    $("proposeButton").disabled=true;
    const iterative=Boolean(p&&p.target===targetAtStart[0]);
    const started=Date.now();
    busy(true,/\b(image|photo|hero|picture|visual|illustration)\b/i.test(i));
    msg(iterative?"Refining the current preview…":"Generating a faithful page preview from the current source…");
    // Force the loading panel to paint before the Worker request begins.
    await new Promise(requestAnimationFrame);
    try{
      const result=await api("/proposal",{target:targetAtStart[0],instruction:i,draft:iterative?p.content:null});
      // Ignore a response that belongs to a page the visitor has since left.
      if(requestId!==proposalSequence||s[0]!==targetAtStart[0]) return;
      const html=previewDocument(workerHtml(result)); // Validate before enabling Proposed.
      const baselineResponse=await fetch("bandsite/"+targetAtStart[1],{cache:"no-store"});
      if(!baselineResponse.ok)throw Error("Could not verify the original page against the proposal.");
      const baseline=previewDocument(await baselineResponse.text());
      if(html===baseline)throw Error("The Worker returned the original page unchanged. No proposal was applied.");
      p={...result,content:html,target:targetAtStart[0]};
      $("proposalTitle").textContent=targetAtStart[2]+" · proposed revision";
      $("proposalSummary").textContent=p.summary||"The AI returned an HTML revision. Compare Current and Proposed below.";
      $("proposalDiff").innerHTML="<ins>Controlled text, style, section, and/or image changes applied in a temporary preview. Nothing has been published.</ins>";
      $("proposal").hidden=false;
      $("proposedButton").disabled=false;
      mode("proposed");
      const a=log();
      a.unshift({page:targetAtStart[1],state:"Controlled preview generated",instruction:i,time:new Date().toLocaleString()});
      save(a.slice(0,12));audit();
      msg(iterative?"Refined preview ready. Nothing has been published.":"Preview ready. Nothing has been published.");
    }catch(e){msg("Preview failed: "+e.message);$("previewNote").textContent="No usable proposed page was received; original page remains visible.";}finally{
      const remaining=800-(Date.now()-started);
      if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining));
      busy(false);
      $("proposeButton").disabled=false;
    }
  }

  function voice(){
    const R=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!R)return msg("Voice transcription is not available in this browser.");
    if(rec)return rec.stop();
    rec=new R();rec.interimResults=true;
    rec.onstart=()=>{msg("Listening…");$("voiceButton").textContent="◉ Listening"};
    rec.onresult=e=>$("instruction").value=[...e.results].map(x=>x[0].transcript).join("");
    rec.onend=()=>{rec=null;$("voiceButton").textContent="◉ Dictate"};
    rec.start();
  }

  function init(){
    $("pageCards").innerHTML=P.map(x=>'<button type="button" class="ops-page" data-id="'+E(x[0])+'" aria-pressed="false"><span><b>'+E(x[2])+'</b><small>'+E(x[3])+'</small></span></button>').join("");
    $("pageCards").onclick=e=>{const x=e.target.closest("[data-id]");if(x)select(x.dataset.id)};
    busy(false);
    select("shag");audit();
    $("voiceButton").onclick=voice;
    $("proposeButton").onclick=propose;
    $("approveButton").textContent="Keep exploring";
    $("approveButton").onclick=()=>{mode("current");msg("Preview retained in your control log. Publishing is disabled in this prototype.")};
    $("discardButton").onclick=()=>{discard();mode("current");msg("Visual preview discarded.")};
    $("baselineButton").onclick=()=>mode("current");
    $("proposedButton").onclick=()=>mode("proposed");
    $("clearAudit").onclick=()=>{delete localStorage.gwWebOpsLog;audit()};
  }
  init();
})();
