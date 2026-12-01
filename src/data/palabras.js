// Palabras del texto visible de un trozo de HTML: fuera lo decorativo (aria-hidden="true") y lo que no es texto (script, style, svg, template).
// Prueba: node src/data/palabras.js
const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;
const INLINE = /^(a|abbr|b|code|em|i|s|small|span|strong|sup)$/i;
export function palabras(html) {
	const hidden = []; // por cada etiqueta abierta: si ella o un padre no se lee
	let text = '';
	for (const [t, close, tag] of html.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)(?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+/g)) {
		if (tag) {
			if (!INLINE.test(tag)) text += ' ';
			if (close) hidden.pop();
			else if (!VOID.test(tag) && !t.endsWith('/>')) hidden.push(hidden.at(-1) || /^(script|style|svg|template)$/i.test(tag) || /\saria-hidden="true"/.test(t));
		} else if (!hidden.at(-1) && !t.startsWith('<!--')) text += t;
	}
	return text.replace(/&nbsp;/g, ' ').replace(/&[#\w]+;/g, "'").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length; // las demás entidades son signos: no parten la palabra
}

if (typeof process !== 'undefined' && process.argv[1]?.endsWith('palabras.js')) {
	const n = palabras('<h1>Dos palabras</h1><div aria-hidden="true"><p>no<br>cuenta</p></div><svg><path/><text>no</text></svg><p>y<img alt="no"> <b>tres</b> más&nbsp;&lt;p&gt; &middot; <!-- no --></p>');
	if (n !== 6) throw new Error(`palabras: ${n}, esperaba 6`);
	console.log('palabras ok');
}
