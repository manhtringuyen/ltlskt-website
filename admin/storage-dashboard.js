(function(){
  'use strict';
  const MB=1e6, SCALE=1000*MB;
  const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n};
  const fmt=n=>(n/MB).toFixed(2)+' MB';
  const validBytes=x=>Number.isFinite(x)&&x>=0;
  function render(data,{out,chart,alerts}){
    const warn=validBytes(data.warningBytes)&&data.warningBytes>0?data.warningBytes:700*MB;
    const limit=validBytes(data.limitBytes)&&data.limitBytes>warn?data.limitBytes:800*MB;
    const rows=Array.isArray(data.repositories)?data.repositories:[];
    const status=x=>!validBytes(x.bytes)||x.status==='unavailable'?'unavailable':x.bytes>=limit?'full':x.bytes>=warn?'warning':'ok';
    const label={ok:'Bình thường',warning:'Cảnh báo ≥ '+warn/MB+' MB',full:'Đạt/vượt '+limit/MB+' MB',unavailable:'Chưa sẵn sàng'};
    out.replaceChildren();chart.replaceChildren();alerts.replaceChildren();
    const legend=el('div','storage-legend');for(const [state,desc] of [['ok','Bình thường'],['warning','Cảnh báo từ '+warn/MB+' MB'],['full','Đạt giới hạn '+limit/MB+' MB'],['unavailable','Chưa có số liệu']]){const item=el('span','storage-key storage-'+state);item.append(el('i','storage-swatch'),document.createTextNode(desc));legend.append(item)}
    chart.append(legend);
    const scaleNote=el('div','storage-scale','Thang đo 0–1.000 MB · Vạch cảnh báo '+warn/MB+' MB và giới hạn '+limit/MB+' MB');chart.append(scaleNote);
    for(const x of rows){
      const state=status(x), known=state!=='unavailable',size=known?fmt(x.bytes):'—',name=String(x.name||'—');
      const row=el('div','storage-chart-row storage-'+state);
      const details=el('div','storage-chart-label');details.append(el('strong','',name),el('span','',size));row.append(details);
      const track=el('div','storage-track');
      if(known){const meter=el('progress','storage-meter');meter.max=SCALE;meter.value=Math.min(x.bytes,SCALE);meter.setAttribute('aria-label',name+': '+size);track.append(meter);
        if(warn===700*MB&&limit===800*MB){track.append(el('span','storage-marker storage-warning-marker'),el('span','storage-marker storage-full-marker'))}
      }else{track.classList.add('storage-unknown');track.append(el('span','','Chưa có số liệu'))}
      row.append(track);
      const note=known?(x.bytes>=limit?(x.bytes>limit?'Vượt '+fmt(x.bytes-limit):'Đã đạt giới hạn'):'Còn '+fmt(limit-x.bytes)+' trước giới hạn'):'Chưa đo được';
      row.append(el('div','storage-chart-note',note));chart.append(row);
      const tr=el('tr','storage-'+state);for(const value of [name,size,known?(x.files??'—'):'—'])tr.append(el('td','',String(value)));
      const td=el('td');td.append(el('span','storage-badge storage-'+state,label[state]));tr.append(td);out.append(tr);
      if(state==='full'||state==='warning'){
        const a=el('div','storage-alert storage-'+state), advice=name==='ltlskt-website'?'Cần giảm dữ liệu trùng lặp tại kho website.':name==='ltlskt-media-01'?'Ảnh mới vượt chỗ còn lại sẽ chuyển sang kho 02 nếu sẵn sàng.':name==='ltlskt-media-02'?'Cần chuẩn bị kho ảnh tiếp theo trước khi hết chỗ.':name==='ltlskt-documents'?'Cần bổ sung kho tài liệu khi gần hết chỗ.':'';
        a.append(el('strong','',name+' — '+label[state]),el('span','',size+' · '+note+'. '+advice));alerts.append(a);
      }else if(state==='unavailable'){const a=el('div','storage-alert storage-unavailable');a.append(el('strong','',name+' — Chưa sẵn sàng'),el('span','','Kiểm tra repository, kết nối hoặc quyền GitHub App.'));alerts.append(a)}
    }
    chart.hidden=!rows.length;
  }
  window.LTLSKTStorageDashboard={render};
})();
