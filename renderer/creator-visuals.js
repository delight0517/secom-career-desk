(() => {
  if (typeof document === 'undefined') return;
  const ns = 'http://www.w3.org/2000/svg';
  function node(name, attrs) {
    const el = document.createElementNS(ns,name);
    Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,String(v)));
    return el;
  }
  function frame(kind) {
    const svg=node('svg',{viewBox:'0 0 160 90',role:'img','aria-label':'촬영 구도 도식'});
    const add=(name,attrs)=>svg.append(node(name,attrs));
    add('rect',{width:160,height:90,fill:'#c8dce8'});
    if (kind==='compare') {
      add('rect',{x:80,width:80,height:90,fill:'#e9d4a6'});
      add('path',{d:'M0 57 L75 38 L160 57 L160 90 L0 90 Z',fill:'#849b8a'});
      add('path',{d:'M80 0 L80 90',stroke:'#fff','stroke-width':3});
    } else {
      add('path',{d:'M0 52 L38 25 L72 49 L112 19 L160 44 L160 90 L0 90 Z',fill:'#789888'});
      add('path',{d:'M67 49 L91 49 L133 90 L25 90 Z',fill:'#b8a99b'});
    }
    if (kind==='table' || kind==='cafe' || kind==='sketch') {
      if(kind==='cafe') add('rect',{x:12,y:8,width:136,height:49,fill:'none',stroke:'#526677','stroke-width':5});
      add('path',{d:'M12 61 L148 61 L160 90 L0 90 Z',fill:'#a78260'});
      if(kind==='table') for (const [x,y] of [[46,71],[78,78],[110,70]]) add('ellipse',{cx:x,cy:y,rx:13,ry:5,fill:'#f5e8d1',stroke:'#705943'});
      else add('path',{d:'M48 65 L104 65 L114 84 L38 84 Z',fill:'#faf0d9',stroke:'#78684e'});
    } else {
      for(const [x,y,w,h] of [[4,36,28,26],[35,41,20,17],[110,34,24,27],[137,28,23,37]]) {
        add('rect',{x,y,width:w,height:h,fill:kind==='compare'&&x>80?'#bc8555':'#9c8173'});
        add('path',{d:'M'+x+' '+y+' l'+(w/2)+' -8 l'+(w/2)+' 8 Z',fill:'#596b73'});
      }
    }
    if(kind!=='sketch') {
      const x=kind==='table'?23:kind==='cafe'?121:kind==='compare'?42:77;
      const y=kind==='table'||kind==='cafe'?49:58;
      add('circle',{cx:x,cy:y, r:5,fill:'#303e49'});
      add('path',{d:'M'+(x-5)+' '+(y+6)+' h10 l3 15 h-6 l-2 -8 l-2 8 h-6 Z',fill:'#303e49'});
    }
    add('rect',{x:1,y:1,width:158,height:88,fill:'none',stroke:'#8394a6'});
    return svg;
  }
  function render(plan) {
    const box=document.createElement('section');
    const title=document.createElement('h3');title.textContent='샷 구성 미리보기';box.append(title);
    const hint=document.createElement('p');hint.textContent='구도 도식입니다. 실제 촬영 이미지와 클릭 성과는 별도로 확인하세요.';box.append(hint);
    const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px';
    [['compare','썸네일 · 실사와 결과'],['wide','전경'],['wide','골목 이동'],['table','식탁 와이드'],['cafe','작업 공간'],['sketch','결과 공개']].forEach(([kind,label])=>{
      const cell=document.createElement('figure');cell.style.margin='0';
      const caption=document.createElement('figcaption');caption.textContent=label;
      cell.append(frame(kind),caption);grid.append(cell);
    });
    box.append(grid);
    const checks=document.createElement('p');
    checks.textContent='검수 · 주제가 즉시 보이는가 / 작은 화면에서 구별되는가 / 제목과 실제 결과가 일치하는가 / 생활 공간과 인물이 함께 보이는가';
    box.append(checks);
    return box;
  }
  window.SecomCreatorVisuals={render};
})();
