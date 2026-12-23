/* =========================================================================
   CoMakers · comportamiento compartido del sitio público
   (index, servicios, nosotras, privacidad, 404). Sin dependencias.
   Todo lo que se mueve respeta "reducir movimiento" del sistema.
   ========================================================================= */
(function(){
  'use strict';
  var d=document, root=d.documentElement;
  root.classList.remove('no-js'); root.classList.add('js');
  var RM=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var FINE=window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if(RM) d.body.classList.add('rm');
  window.CM={RM:RM,FINE:FINE};

  /* ---------- WhatsApp: un solo número y mensaje para todo el sitio ---------- */
  var WA='https://wa.me/5492494209868?text=';
  var WA_MSG='Hola CoMakers! Quiero potenciar mi marca ✨';
  d.querySelectorAll('[data-wa]').forEach(function(a){
    var msg=a.getAttribute('data-wa')||WA_MSG;
    a.href=WA+encodeURIComponent(msg);
    a.target='_blank'; a.rel='noopener';
  });

  /* ---------- menú del celular ---------- */
  var burger=d.getElementById('burger'), links=d.getElementById('navlinks');
  function setMenu(open){
    if(!burger||!links) return;
    links.classList.toggle('open',open);
    burger.setAttribute('aria-expanded',open?'true':'false');
    burger.setAttribute('aria-label',open?'Cerrar menú':'Abrir menú');
  }
  if(burger&&links){
    burger.addEventListener('click',function(){ setMenu(!links.classList.contains('open')); });
    links.querySelectorAll('a').forEach(function(a){ a.addEventListener('click',function(){ setMenu(false); }); });
    d.addEventListener('keydown',function(e){ if(e.key==='Escape'&&links.classList.contains('open')){ setMenu(false); burger.focus(); } });
    d.addEventListener('click',function(e){ if(links.classList.contains('open')&&!links.contains(e.target)&&!burger.contains(e.target)) setMenu(false); });
  }

  /* ---------- pastilla del menú que se desliza ---------- */
  var pill=d.querySelector('.navpill');
  if(pill){
    var blob=d.createElement('span'); blob.className='blob'; blob.setAttribute('aria-hidden','true');
    pill.insertBefore(blob,pill.firstChild);
    var active=pill.querySelector('a.active');
    function moveTo(a){
      if(!a){ blob.style.opacity='0'; return; }
      blob.style.opacity='1';
      blob.style.width=a.offsetWidth+'px';
      blob.style.transform='translateX('+a.offsetLeft+'px)';
    }
    moveTo(active);
    pill.querySelectorAll('a').forEach(function(a){
      a.addEventListener('mouseenter',function(){ moveTo(a); });
      a.addEventListener('focus',function(){ moveTo(a); });
    });
    pill.addEventListener('mouseleave',function(){ moveTo(active); });
    window.addEventListener('resize',function(){ moveTo(active); });
    if(d.fonts&&d.fonts.ready) d.fonts.ready.then(function(){ moveTo(active); });
  }

  /* ---------- nav al bajar + barra de progreso ---------- */
  var nav=d.querySelector('nav.site');
  var bar=d.createElement('div'); bar.className='progress'; bar.setAttribute('aria-hidden','true');
  d.body.appendChild(bar);
  var ticking=false;
  function onScroll(){
    var y=window.scrollY||0, h=root.scrollHeight-window.innerHeight;
    if(nav) nav.classList.toggle('scrolled',y>8);
    bar.style.setProperty('--p',h>0?Math.min(1,y/h).toFixed(4):0);
    ticking=false;
  }
  window.addEventListener('scroll',function(){ if(!ticking){ ticking=true; requestAnimationFrame(onScroll); } },{passive:true});
  onScroll();

  /* ---------- títulos palabra por palabra ---------- */
  function splitWords(el){
    var i=0;
    (function walk(node){
      Array.prototype.slice.call(node.childNodes).forEach(function(n){
        if(n.nodeType===3){
          var parts=n.textContent.split(/(\s+)/), frag=d.createDocumentFragment();
          parts.forEach(function(p){
            if(!p) return;
            if(/^\s+$/.test(p)){ frag.appendChild(d.createTextNode(p)); return; }
            var s=d.createElement('span'); s.className='w'; s.style.setProperty('--i',i++); s.textContent=p; frag.appendChild(s);
          });
          node.replaceChild(frag,n);
        } else if(n.nodeType===1 && !n.classList.contains('w')){
          // un <em> o <span class="mark"> entero entra como una sola pieza
          if(n.children.length===0 && !/\s/.test(n.textContent.trim())){ n.classList.add('w'); n.style.setProperty('--i',i++); }
          else walk(n);
        }
      });
    })(el);
    // lectores de pantalla: el título se lee de corrido, no palabra por palabra
    if(!el.getAttribute('aria-label')) el.setAttribute('aria-label',el.textContent.replace(/\s+/g,' ').trim());
    Array.prototype.forEach.call(el.children,function(c){ c.setAttribute('aria-hidden','true'); });
  }
  d.querySelectorAll('.words').forEach(function(el){ if(!RM) splitWords(el); el.classList.add('split'); if(RM) el.classList.add('in'); });

  /* ---------- aparición al bajar ---------- */
  var targets=d.querySelectorAll('.reveal,.words');
  if('IntersectionObserver' in window && !RM){
    var io=new IntersectionObserver(function(es){
      es.forEach(function(e){ if(e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); d.dispatchEvent(new CustomEvent('cm:in',{detail:e.target})); } });
    },{threshold:.14,rootMargin:'0px 0px -6% 0px'});
    targets.forEach(function(el){ io.observe(el); });
  } else {
    targets.forEach(function(el){ el.classList.add('in'); });
  }

  /* ---------- botones "magnéticos" (solo con mouse) ---------- */
  if(FINE && !RM){
    d.querySelectorAll('.mag').forEach(function(el){
      var raf=0;
      el.addEventListener('pointermove',function(e){
        var r=el.getBoundingClientRect();
        var x=(e.clientX-r.left-r.width/2)*.18, y=(e.clientY-r.top-r.height/2)*.28;
        cancelAnimationFrame(raf);
        raf=requestAnimationFrame(function(){ el.style.transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px)'; });
      });
      el.addEventListener('pointerleave',function(){ cancelAnimationFrame(raf); el.style.transform=''; });
    });
  }

  /* ---------- videos propios: tocar para reproducir, uno a la vez ---------- */
  d.querySelectorAll('.vreel').forEach(function(card){
    var v=card.querySelector('video'), btn=card.querySelector('.vplay');
    if(!v||!btn) return;
    btn.addEventListener('click',function(){
      v.setAttribute('controls','');
      card.classList.add('playing');
      var p=v.play(); if(p&&p.catch) p.catch(function(){});
      v.focus({preventScroll:true});
    });
    v.addEventListener('ended',function(){ card.classList.remove('playing'); v.removeAttribute('controls'); btn.focus({preventScroll:true}); });
  });
  d.addEventListener('play',function(ev){
    d.querySelectorAll('video').forEach(function(v){ if(v!==ev.target && !v.paused) v.pause(); });
  },true);

  /* ---------- el botón flotante se corre cuando aparece el pie ---------- */
  var fab=d.querySelector('.wa-fab'), foot=d.querySelector('footer.site');
  if(fab&&foot&&'IntersectionObserver' in window){
    new IntersectionObserver(function(es){ es.forEach(function(e){ fab.classList.toggle('away',e.isIntersecting); }); },{threshold:.15}).observe(foot);
  }

  /* ---------- año del pie ---------- */
  d.querySelectorAll('[data-year]').forEach(function(el){ el.textContent=new Date().getFullYear(); });
})();
