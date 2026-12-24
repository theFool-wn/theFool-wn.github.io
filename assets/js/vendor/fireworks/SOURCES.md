# Firework Simulator v2

Author: Caleb Miller. Original application: [Firework Simulator v2 on CodePen](https://codepen.io/MillerTime/pen/XgpNwb). The public Pen is distributed under CodePen's [MIT licensing terms](https://blog.codepen.io/documentation/licensing/). The license notice is included in [LICENSE](LICENSE).

## Source verification

The application markup, compiled style sheet, and engine were obtained from the author's [official debug rendering](https://cdpn.io/pen/debug/XgpNwb). The engine and markup match the public CodePen exports from [2022](https://gist.github.com/llxiaoyuan/50e9107167ea64b3288168a049662361) and [2024](https://gist.github.com/cxfjh/07d88a3308d6e32dc91416ef40f2dde4) after normalizing line endings and boundary whitespace. The local `fireworks.js` retains the 2024 export contents byte-for-byte; the local `fireworks.css` is the compiled CSS extracted from the official render.

## Runtime resources

| Resource | Original location / provenance |
| --- | --- |
| `fireworks.js`, `fireworks.css` | Original Firework Simulator v2 engine and compiled style sheet |
| `Stage-0.1.4.js` | [Caleb Miller's original Stage/Ticker library](https://assets.codepen.io/329180/Stage%400.1.4.js) |
| `MyMath.js` | [Caleb Miller's original math library](https://assets.codepen.io/329180/MyMath.js) |
| `fscreen-1.0.1.js` | [Original Fscreen build used by the Pen](https://assets.codepen.io/329180/fscreen%401.0.1.js), [MIT license](fscreen-LICENSE) |
| `reset-2.0.min.css` | [CodePen's reset stylesheet](https://public.codepenassets.com/css/reset-2.0.min.css), based on [Eric Meyer's public-domain CSS reset](https://meyerweb.com/eric/tools/css/reset/) |
| `RussoOne-Regular.ttf` | [Original Russo One font, Google Fonts repository](https://github.com/google/fonts/tree/main/ofl/russoone), [OFL 1.1](OFL-RussoOne.txt) |
| `firework-burst-icon-v2.png` | [Original v2 icon](https://s3-us-west-2.amazonaws.com/s.cdpn.io/329180/firework-burst-icon-v2.png) |
| `audio/*.mp3` | Original nine sound files referenced by the author's engine under `https://s3-us-west-2.amazonaws.com/s.cdpn.io/329180/` |

The icon, sound files, and dependency files are downloaded copies of the original referenced assets. No separate media license metadata was supplied in the Pen.

## Site integration

`_pages/fireworks.html` uses the author's body markup and replaces CodePen's hosting wrapper with Jekyll's versioned local resource links. The hidden SVG sprite container's inline style is moved into `assets/css/fireworks.css`, which also declares the local Russo One font. `assets/js/fireworks.js` sets the original sound manager's audio resource path on the engine script's `load` event before its startup timer runs. The vendored engine and compiled style sheet require no behavioral modifications for this integration.

The original `/fireworks/` route is retained.

## Runtime file SHA-256 digests

```text
7f5f2c53b0eb018ea5b8119ce5f135c733417c4dc12b52b9890595ff839e58ec  audio/burst-sm-1.mp3
f7162d57f735b1cceb24a35a5a73bdfab1ee2a2720bd9c41c3f68a1c763a7463  audio/burst-sm-2.mp3
4e7b4737795f3cd26ef95412f3cdb006f4f4b2650f891b78ab38378798c185a8  audio/burst1.mp3
456df7c7da38c32b757c9855387c7fbf6b92b75b900104b0e5f06fb02ada1480  audio/burst2.mp3
efb41dd41386bebbf90db0c862149d92bd7816b347e4988b02c9d96e5f100a97  audio/crackle-sm-1.mp3
4b7e57ba8e41bfd040f9c0146376d494839a51da9a3b03e70fedc5efbc39c5a9  audio/crackle1.mp3
751ac519fc6b5812e01fd3ba14db7df03dfdbb8e203fb10bb7f38686ab29a86d  audio/lift1.mp3
040c63757ec7c34d56d55f7cc46de67468778556e99df0367066f30cb7f87561  audio/lift2.mp3
6ebed2d1cd09220e920bbdbd5a2fb4fb50def6fb24624f8de834732a40565f96  audio/lift3.mp3
95446b9ad084922f50e6cec1aeb508ef5c488af427d42151fa96d85d01fd9add  firework-burst-icon-v2.png
613b8330af7c2f82165e2afbb64ccbcf4750e90027d769f7dbfff2028c777673  fireworks.css
893f2a822eba943a0f419afd5778c796659d1ce60bd95ffb7ca61b6492b42547  fireworks.js
9f47a34638a7469006c661af72c8ca7ad9b6522e53f974b208c5a0db5003e073  fscreen-1.0.1.js
cac8027170e67e45220f3d18a0ff47953a4b529fbdf0b0f6880b177efd3abb99  MyMath.js
82f1278f66b192a223e306d884f8db595ef3b6d829cc1544807b9bf40019403e  reset-2.0.min.css
bc0abcc660bd8b7ad3000ecb2898a27c58a29a50f7ec81652fa12e75148d09df  RussoOne-Regular.ttf
5ea456bd65c1ec4b2540569d00f097c9417d8be24cb1903e5c64274b37ff7b9a  Stage-0.1.4.js
```
