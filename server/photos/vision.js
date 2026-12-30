/**
 * Looks at photos with Apple's own Vision, which is part of macOS. Runs in `osascript -l JavaScript`, so nothing has to
 * be installed or downloaded, and no photo leaves this Mac.
 * Reads one JSON line for each photo, {"id", "image"} with the picture in base64, and answers each with one JSON line.
 */
ObjC.import('Foundation');
ObjC.import('Vision');

/* global $, ObjC */
function run() {
  const input = $.NSFileHandle.fileHandleWithStandardInput;
  const output = $.NSFileHandle.fileHandleWithStandardOutput;
  const say = (answer) => output.writeData($(`${JSON.stringify(answer)}\n`).dataUsingEncoding($.NSUTF8StringEncoding));

  // Judging how pleasing a photo is came with macOS 15.
  const system = Number($.NSProcessInfo.processInfo.operatingSystemVersion.majorVersion);
  if (system < 15) return void say({ ready: false, why: 'old-system' });
  say({ ready: true });

  const waiting = $.NSMutableData.data;
  const newline = $('\n').dataUsingEncoding($.NSUTF8StringEncoding);
  for (;;) {
    const some = input.availableData;
    if (!Number(some.length)) return;
    waiting.appendData(some);
    for (;;) {
      const all = $.NSMakeRange(0, waiting.length);
      const end = waiting.rangeOfDataOptionsRange(newline, 0, all);
      if (!Number(end.length)) break;
      const line = waiting.subdataWithRange($.NSMakeRange(0, end.location));
      const text = ObjC.unwrap($.NSString.alloc.initWithDataEncoding(line, $.NSUTF8StringEncoding));
      waiting.replaceBytesInRangeWithBytesLength($.NSMakeRange(0, Number(end.location) + 1), null, 0);
      const { id, image } = JSON.parse(text);
      let seen = null;
      try {
        seen = look(image);
      } catch (error) {
        /* It stays null, and then a person decides. */
      }
      say({ id, seen });
    }
  }
}

function look(image) {
  const data = $.NSData.alloc.initWithBase64EncodedStringOptions(image, 0);
  const handler = $.VNImageRequestHandler.alloc.initWithDataOptions(data, $.NSDictionary.dictionary);
  const beauty = $.VNCalculateImageAestheticsScoresRequest.alloc.init;
  const things = $.VNClassifyImageRequest.alloc.init;
  const faces = $.VNDetectFaceCaptureQualityRequest.alloc.init;
  const all = $.NSMutableArray.array;
  for (const request of [beauty, things, faces]) all.addObject(request);
  if (!handler.performRequestsError(all, null)) return null;

  const list = (request) =>
    Array.from({ length: Number(request.results.count) }, (_, i) => request.results.objectAtIndex(i));
  // There are over a thousand things. Asking for them one by one would take longer than looking at the photo.
  const column = (key) => ObjC.unwrap(things.results.valueForKey(key).componentsJoinedByString('\n')).split('\n');
  const [score] = list(beauty);
  const [names, sure] = [column('identifier'), column('confidence')];
  const labels = {};
  names.forEach((name, i) => {
    if (sure[i] >= 0.05) labels[name] = Math.round(sure[i] * 100) / 100;
  });
  return {
    beauty: Number(score.overallScore),
    utility: Boolean(score.isUtility),
    labels,
    faces: list(faces).map((face) => ({
      quality: Number(ObjC.unwrap(face.faceCaptureQuality)),
      height: Number(face.boundingBox.size.height),
    })),
  };
}
