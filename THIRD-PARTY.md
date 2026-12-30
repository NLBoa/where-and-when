# Third-party parts

The [PolyForm Noncommercial license](LICENSE) covers the game's own code and pictures. These parts come from others and keep their own terms.

| Part | From | License |
|---|---|---|
| Town names and positions, in `assets/gazetteer.tsv.gz` | [GeoNames](https://www.geonames.org), shortened for this game | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| VT323, the font | [The VT323 Project Authors](https://fonts.google.com/specimen/VT323) | SIL Open Font License 1.1, in `client/public/fonts/OFL.txt` |
| CLIP, the model that sorts photos | [OpenAI](https://github.com/openai/CLIP), [converted to ONNX](https://huggingface.co/Xenova/clip-vit-base-patch32) | MIT, copyright (c) 2021 OpenAI |
| npm packages | Listed in `package.json` | Each has its own, in its folder in `node_modules` |

## In the Docker image

The image also brings these along, so their terms come with it:

| Part | License |
|---|---|
| [Debian](https://www.debian.org/legal/licenses/) 13, the system underneath | Several, in `/usr/share/doc` in the image |
| [Node.js](https://github.com/nodejs/node/blob/main/LICENSE) | MIT, and those of its own parts |
| [sharp](https://github.com/lovell/sharp), which resizes photos | Apache 2.0 |
| [libvips](https://github.com/lovell/sharp-libvips), which sharp uses | LGPL 3.0 or later, and those of its own parts |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime), which runs CLIP | MIT |

## The MIT license of CLIP

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
