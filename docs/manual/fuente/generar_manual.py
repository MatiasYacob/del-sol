"""Genera el HTML navegable y su inventario sin leer secretos del proyecto."""
from pathlib import Path
import argparse, hashlib, html, json, re, shutil, unicodedata

ROOT = Path(__file__).resolve().parent.parent

def slug(text):
    value = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', value.lower()).strip('-')

def inline(text):
    return ''.join('<code>'+html.escape(part[1:-1])+'</code>' if part.startswith('`') and part.endswith('`') else html.escape(part) for part in re.split(r'(`[^`]+`)', text))

def render(lines):
    output=[]; headings=[]; i=0
    while i < len(lines):
        line=lines[i]
        if not line.strip(): i+=1; continue
        if line.startswith('```'):
            code=[]; i+=1
            while i<len(lines) and not lines[i].startswith('```'): code.append(lines[i]); i+=1
            output.append('<pre><code>'+html.escape('\n'.join(code))+'</code></pre>'); i+=1; continue
        if line.startswith('#'):
            level=len(line)-len(line.lstrip('#')); title=line[level:].strip(); anchor=slug(title)
            if level==2: output.append('</section><section class="chapter">')
            output.append(f'<h{level} id="{anchor}">{html.escape(title)}</h{level}>')
            if level in (2,3): headings.append((level,title,anchor))
            i+=1; continue
        if line.startswith('|'):
            rows=[]
            while i<len(lines) and lines[i].startswith('|'):
                cells=[s.strip() for s in lines[i].strip().strip('|').split('|')]
                if not all(re.match(r'^:?-+:?$',c) for c in cells): rows.append(cells)
                i+=1
            output.append('<table><thead><tr>'+''.join('<th>'+inline(c)+'</th>' for c in rows[0])+'</tr></thead><tbody>')
            for row in rows[1:]: output.append('<tr>'+''.join('<td>'+inline(c)+'</td>' for c in row)+'</tr>')
            output.append('</tbody></table>');continue
        if re.match(r'^\d+\. ',line):
            output.append('<ol>')
            while i<len(lines) and re.match(r'^\d+\. ',lines[i]):
                output.append('<li>'+inline(re.sub(r'^\d+\. ','',lines[i]))+'</li>');i+=1
            output.append('</ol>');continue
        if line.startswith('- '):
            output.append('<ul>')
            while i<len(lines) and lines[i].startswith('- '): output.append('<li>'+inline(lines[i][2:])+'</li>');i+=1
            output.append('</ul>');continue
        paragraph=[line]; i+=1
        while i<len(lines) and lines[i].strip() and not lines[i].startswith(('#','|','```','- ')) and not re.match(r'^\d+\. ',lines[i]): paragraph.append(lines[i]);i+=1
        output.append('<p>'+inline(' '.join(paragraph))+'</p>')
    return '\n'.join(output),headings

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--proyecto',type=Path);args=parser.parse_args()
    text=(ROOT/'fuente/Manual-del-sistema.md').read_text(encoding='utf-8')
    page_map={}
    page_map_file=ROOT/'fuente/indice-paginas.json'
    if page_map_file.exists():
        page_data=json.loads(page_map_file.read_text(encoding='utf-8'))
        if page_data.get('fuente_sha256')==hashlib.sha256(text.encode('utf-8')).hexdigest():
            page_map=page_data.get('paginas',{})
    body,headings=render(text.splitlines())
    # La portada y el índice se imprimen antes del cuerpo del manual.
    prefix,chapters=body.split('</section>',1)
    index='<section class="contents"><h2 id="indice">Índice general</h2><ol class="contents-list">'+''.join(f'<li><a href="#{a}">{html.escape(t)}</a><span class="toc-page" data-target="{a}">{page_map.get(a, "")}</span></li>' for level,t,a in headings if level==2)+'</ol><p>Los títulos y el índice son enlaces. Los números corresponden al PDF de esta edición. En la versión digital también se puede buscar con Ctrl+F.</p></section>'
    navigation=''.join(f'<a class="nav-level-{level}" href="#{a}">{html.escape(t)}</a>' for level,t,a in headings)
    document='''<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Manual técnico Del Sol</title><link rel="stylesheet" href="recursos/manual.css"></head><body><nav aria-label="Índice del manual"><a class="nav-brand" href="#indice">DEL SOL · MANUAL</a><label for="buscar">Buscar en títulos</label><input id="buscar" type="search" placeholder="Por ejemplo: seguridad">'''+navigation+'''</nav><main><section class="cover"><img src="recursos/logo-del-sol.png" alt="Logo Del Sol">'''+prefix+'</section>'+index+chapters+'''</section></main><script>document.querySelector('#buscar').addEventListener('input',function(){const q=this.value.toLocaleLowerCase('es');document.querySelectorAll('nav a:not(.nav-brand)').forEach(a=>a.hidden=!a.textContent.toLocaleLowerCase('es').includes(q));});</script></body></html>'''
    (ROOT/'manual.html').write_text(document,encoding='utf-8')
    if args.proyecto:
        project=args.proyecto.resolve(); inventory=[]
        candidates=[]
        for folder in ['apps/backend/src','apps/backend/scripts','apps/backend/test','apps/frontend/src','apps/frontend/test','scripts/ci','.github/workflows','database','docs']:
            candidates.extend((project/folder).rglob('*'))
        candidates.extend([project/'package.json',project/'package-lock.json',project/'apps/backend/package.json',project/'apps/frontend/package.json',project/'apps/backend/tsconfig.json',project/'apps/frontend/tsconfig.json',project/'apps/frontend/vite.config.ts'])
        for path in sorted(set(candidates)):
            if not path.is_relative_to(project/'docs/manual') and path.is_file() and path.suffix in ('.ts','.tsx','.css','.mjs','.sql','.md','.json','.yml','.yaml'):
                data=path.read_bytes();inventory.append({'archivo':path.relative_to(project).as_posix(),'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()})
        missing=[name for name in ['README.md','package.json','package-lock.json','.gitignore','.git/HEAD','.git/config'] if not (project/name).is_file()]
        (ROOT/'fuente/inventario-fuentes.json').write_text(json.dumps({'fecha':'2026-12-26','proyecto':str(project),'archivos_ausentes':missing,'fuentes':inventory},ensure_ascii=False,indent=2),encoding='utf-8')
        logo=project/'apps/frontend/public/logo-del-sol.png'
        if logo.exists():shutil.copy2(logo,ROOT/'recursos/logo-del-sol.png')
    print(json.dumps({'capitulos':sum(l==2 for l,_,_ in headings),'subsecciones':sum(l==3 for l,_,_ in headings),'palabras':len(text.split()),'html':str(ROOT/'manual.html')},ensure_ascii=False))

if __name__=='__main__':main()
