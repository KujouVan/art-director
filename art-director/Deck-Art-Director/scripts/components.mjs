// Search the shipped executable library, never the online reference catalog.
import kit from "../runtime/dad-components.js";
import cues from "../runtime/dad-cues.js";
const [arg, ...rest] = process.argv.slice(2);
try {
  if (arg === "--brief") {
    console.log(Object.entries({...kit.catalog,...cues.catalog}).map(([id,r])=>id+" "+r.name).join(" · "));
    console.log(Object.entries(cues.names).map(([id,name])=>id+" "+name).join(" · "));
  } else if (arg === "--html") {
    const raw = rest.join(" ").trim();
    const input=raw.startsWith("[") || raw.startsWith("{") ? JSON.parse(raw) : {id:raw};
    const {id,...opts}=input;
    console.log(Object.hasOwn(cues.catalog,id)?cues.markup(id,opts):kit.markup(input));
  } else if (arg === "--help") {
    console.log('node scripts/components.mjs [关键词/ID] | --brief | --html ID | --html \'[{"id":"sparkler","x":660}]\'');
  } else {
    const terms = [arg, ...rest].filter(Boolean).join(" ").toLowerCase().split(/\s+/);
    const results = Object.entries({...kit.catalog,...cues.catalog}).filter(([id, r]) =>
      terms.every((q) => [id, r.name, r.tags, r.source, r.about].join(" ").toLowerCase().includes(q)),
    );
    console.log(
      JSON.stringify(
        results.map(([id, r]) =>
          results.length === 1
            ? Object.hasOwn(cues.catalog,id)?{id,...r,html:cues.markup(id),presets:id==="shake"?cues.presets:undefined}:{ id, ...r, options: kit.options(id), html: kit.markup(id) }
            : { id, name: r.name, source: r.source, about: r.about },
        ),
        null,
        2,
      ),
    );
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
