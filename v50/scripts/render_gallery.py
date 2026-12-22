"""Render the workshop's fallback frames from a local checkout. See ../README.md."""
import argparse
import base64
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

VIEWS = Path(__file__).resolve().parents[1] / 'views'
FRAMES = [f'spin{i}' for i in range(48)] + [
    'open', 'bay', 'boot', 'interior', 'driver', 'console', 'seats', 'bench',
    'under', 'brakes', 'exploded', 'dark',
    'section', 'timing', 'drive', 'gearbox',
]

# Keep the camera in model coordinates. A fixed radius crops the long side views.
CAPTURE = """async name => {
    const a = window.APP;
    function orbit(i, scale=1, slope=.163, y=.701) {
        const theta = Math.PI/4 + i*Math.PI/24;
        const c = Math.cos(theta), s = Math.sin(theta);
        const x = -.056 + .35*c, r = scale*(5.81 + 1.8*Math.abs(s)**1.4);
        return {pos:[x+r*c, y+r*(slope-.048*c**4), r*s], target:[x,y,0], fov:27};
    }
    const doors = Object.fromEntries(Object.keys(a.state.doors).map(k => [k,1]));
    const extras = {
        open:{view:'front34',cam:orbit(0,1.17,.198,.983),state:{doors}},
        bay:{view:'bay',state:{doors:{bonnet:1}}},
        boot:{view:'boot',state:{doors:{tailgate:1}}},
        interior:{view:'interior'}, driver:{view:'driver'}, console:{view:'console'},
        seats:{view:'seats'}, bench:{view:'bench'},
        under:{view:'under'},
        brakes:{view:'wheel',hideParts:['wh_fr']},
        exploded:{view:'front34',explode:.85,cam:orbit(0,1.32,.298,1.195)},
        dark:{view:'rear34',cam:orbit(24,1,.165),dark:true,
              state:{blink:true,lights:{head:2,brake:1,indLeft:1,indRight:1}}},
        section:{view:'section'}, timing:{view:'timing'}, drive:{view:'drive'},
        gearbox:{view:'gearbox',state:{gear:'3'}}
    };
    if (name.startsWith('spin')) {
        const cam = orbit(Number(name.slice(4)));
        a.camera.position.set(...cam.pos);
        a.controls.target.set(...cam.target);
        a.camera.fov = cam.fov;
        a.camera.updateProjectionMatrix();
        a.controls.update();
        a.frame(.016);
    } else {
        await a.test({reset:true,...extras[name]});
    }
    const gl = a.renderer.getContext();
    if (gl.isContextLost() || gl.getError() || !a.renderer.info.render.triangles)
        throw Error('WebGL render failed for '+name);
    const out = document.createElement('canvas');
    out.width = 1280;
    out.height = 820;
    const ctx = out.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(a.renderer.domElement,0,0,out.width,out.height);
    return out.toDataURL('image/webp',.92);
}"""


def render(frames):
    pending = {}
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                     args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width': 2464, 'height': 1579}, device_scale_factor=1)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
        # Seed the grain on materials for this export only.
        page.add_init_script("""let seedV50 = 2004;
            Math.random = () => (seedV50 = Math.imul(1664525,seedV50)+1013904223 >>> 0) / 2**32;""")
        page.goto('http://127.0.0.1:8765/v50/?test')
        page.wait_for_function("window.APP?.ready || document.body.classList.contains('flat')", timeout=120000)
        if not page.evaluate('!!window.APP?.ready'):
            raise RuntimeError(f'Workshop did not start with WebGL 2. {errors}')
        print(page.evaluate("async () => (await import('/v50/js/checks.js')).checkV50()"), flush=True)
        # checkV50 leaves the closed car in front34. Render the orbit before the detail views.
        for name in FRAMES:
            if frames and name not in frames:
                continue
            uri = page.evaluate(CAPTURE, name)
            header, data = uri.split(',', 1)
            if header != 'data:image/webp;base64' or errors:
                raise RuntimeError(f'Failed to render {name}. {errors}')
            pending[name + '.webp'] = base64.b64decode(data, validate=True)
            print(name, flush=True)
        pending['parts.json'] = page.evaluate("""() => JSON.stringify([...APP.PARTS.values()]
             .map(({userData:p}) => ({name:p.name,desc:p.desc,specs:p.specs,group:APP.SYS[p.sys].name})))""").encode()
        browser.close()
    if errors:
        raise RuntimeError(errors)
    for filename, data in pending.items():
        (VIEWS / filename).write_bytes(data)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('frames', nargs='*', help='Optional frame names, e.g. spin18 boot dark')
    args = parser.parse_args()
    unknown = set(args.frames) - set(FRAMES)
    if unknown:
        parser.error(f'Unknown frames: {sorted(unknown)}')
    render(args.frames)
