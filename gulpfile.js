
const gulp     = require('gulp'),
  crypto       = require('crypto'),
  fs           = require('fs'),
  path         = require('path'),
  { Transform } = require('stream'),
  argv         = require('minimist')(process.argv.slice(2)),
  less         = require('gulp-less'),
  sync         = require('browser-sync'),
  webpack      = require('webpack-stream'),
  del          = require('del'),
  sharp        = require('sharp'),
  autoprefixer = require('autoprefixer'),
  postcss      = require('gulp-postcss'),
  csso         = require('gulp-csso'),
  pug          = require('gulp-pug'),
  proxy        = require('http-proxy-middleware'),
  pkg          = require('./package.json');

// load .env configurations
require('dotenv').config();

const opt = {
  buildDir: 'build'
};

// load env

// load ci version
const VERSION = process.env.VERSION || fs.readFileSync(path.join(__dirname, 'VERSION')).toString();

// Static HTML build
const pugOpt = {
  basedir: 'src/templates',
  doctype: 'html',
  pretty: true,
  data: {
    VERSION,
    TIMESTAMP: new Date().toISOString().split('.').shift(),
  }
};

gulp.task('html:pages', function() {
  return gulp.src('src/templates/pages/**/*.pug')
    .pipe(pug(pugOpt))
    .pipe(gulp.dest(opt.buildDir))
    .pipe(sync.stream({ once: true }))
});

gulp.task('html:views', function() {
  return gulp.src('src/templates/views/**/*.pug')
    .pipe(pug(pugOpt))
    .pipe(gulp.dest(`${opt.buildDir}/views`))
    .pipe(sync.stream({ once: true }))
});

gulp.task('html', gulp.parallel('html:pages', 'html:views'));

// Styles
gulp.task('styles', function() {
  return gulp.src(['src/styles/**/*.less', '!src/styles/**/_*.less'])
    .pipe(less({ relativeUrls: true }))
    // .pipe(concat('style.css'))
    .pipe(postcss([autoprefixer()]))
    .pipe(csso())
    .pipe(gulp.dest(`${opt.buildDir}/styles`))
    .pipe(sync.stream({
      once: true
    }));
});

// Scripts
gulp.task('scripts', function() {
  const wpconf = require('./webpack.config');
  const { production } = argv;
  return gulp.src('src/scripts/*.js')
    .pipe(webpack({
      ...wpconf,
      mode: production ? 'production' : 'development',
      devtool: production ? false : 'eval',
    }))
    .pipe(gulp.dest(opt.buildDir))
    .pipe(sync.stream({
      once: true
    }));
});

// Images

// copy images into build
gulp.task('image:copy', function() {
  return gulp.src('src/images/**/*', { encoding: false })
    .pipe(gulp.dest(`${opt.buildDir}/images`))
});

// PNG and JPEG are encoded again for the web, every other file stays as it is
const jpeg = image => image.jpeg({ mozjpeg: true, quality: 55 });
const encoders = {
  '.png': image => image.png({ palette: true, quality: 50, effort: 10 }),
  '.jpg': jpeg,
  '.jpeg': jpeg,
};

// keeps the original of a picture that does not get smaller or that sharp cannot read
function optimize() {
  return new Transform({
    objectMode: true,
    async transform(file, encoding, done) {
      const encode = encoders[file.extname.toLowerCase()];
      if (encode && file.isBuffer()) {
        try {
          const contents = await encode(sharp(file.contents).autoOrient()).toBuffer();
          if (contents.length < file.contents.length) file.contents = contents;
        } catch (e) {
          console.warn(`${file.relative} is not optimized: ${e.message}`);
        }
      }
      done(null, file);
    }
  });
}

// optimize images
gulp.task('image:optimize', function() {
  return gulp.src(`${opt.buildDir}/images/**/*`, { encoding: false })
    .pipe(optimize())
    .pipe(gulp.dest(`${opt.buildDir}/images`));
});

gulp.task('images', gulp.series('image:copy', 'image:optimize'));

// Copy
gulp.task('copy', function() {
  return gulp.src([
    'src/*',
    '!src/images/*',
    '!src/styles/*',
    '!src/scripts/*'
  ], {
    base: 'src',
    encoding: false
  })
    .pipe(gulp.dest(opt.buildDir))
    .pipe(sync.stream({
      once: true
    }));
});

// The font comes with the shop, so no page asks another host for it
gulp.task('font', function() {
  const dir = path.dirname(require.resolve('@fontsource-variable/quicksand/package.json'));
  return gulp.src([`${dir}/files/quicksand-latin-wght-normal.woff2`, `${dir}/LICENSE`], { encoding: false })
    .pipe(gulp.dest(`${opt.buildDir}/fonts`));
});

// NOTICE and the licences of the packages in the scripts go wherever the shop goes
gulp.task('licenses', function(done) {
  const texts = Object.keys(pkg.dependencies).map(name => {
    const file = require.resolve(`${name}/package.json`);
    const dir = path.dirname(file);
    const license = fs.readdirSync(dir).find(f => /^licen[cs]e/i.test(f));
    return `${name} ${require(file).version}\n\n${fs.readFileSync(path.join(dir, license), 'utf8').trim()}\n`;
  });
  const notice = fs.readFileSync(path.join(__dirname, 'NOTICE'), 'utf8');
  fs.mkdirSync(opt.buildDir, { recursive: true });
  fs.writeFile(`${opt.buildDir}/licenses.txt`, [notice, ...texts].join(`\n${'-'.repeat(72)}\n\n`), done);
});

// Server

gulp.task('server', function() {
  // READ the API_PROXY environment variable for the shop services
  const { API_PROXY = 'http://localhost:8080' } = process.env;
  sync.init({
    notify: false,
    open: false,
    port: 3000,
    ui: false,
    routes: { '/': 'index.html' },
    middleware: [ proxy.createProxyMiddleware({
      pathFilter: '/api',
      target: API_PROXY,
    }) ],
    server: {
      baseDir: opt.buildDir
    }
  });
});

// Clean

gulp.task('clean', function() {
  return del(opt.buildDir);
});

// Watch

gulp.task('watch:html', function() {
  return gulp.watch('src/templates/**/*.pug', gulp.series('html'));
});

gulp.task('watch:styles', function() {
  return gulp.watch('src/styles/**/*.less', gulp.series('styles'));
});

gulp.task('watch:scripts', function() {
  return gulp.watch('src/scripts/**/*.js', gulp.series('scripts'));
});

gulp.task('watch:copy', function() {
  return gulp.watch([
    'src/*',
    '!src/images/*',
    '!src/styles/*',
    '!src/scripts/*'
  ], gulp.series('copy'));
});

gulp.task('watch', gulp.parallel(
  'watch:html',
  'watch:styles',
  'watch:scripts',
  'watch:copy'
));

// Build

// nginx tells two versions of a file apart by time and size only. So the time of
// each file is made from its content, a day between 1970 and 2004: a changed file
// gets another one, and an unchanged file keeps it in every version
gulp.task('times', function(done) {
  fs.readdirSync(opt.buildDir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => path.join(entry.parentPath, entry.name))
    .forEach(file => {
      const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest();
      const time = hash.readUInt32BE() >>> 2;
      fs.utimesSync(file, time, time);
    });
  done();
});

gulp.task('build', gulp.series(
  'clean',
  gulp.parallel(
    'html',
    'styles',
    'scripts',
    'copy',
    'images',
    'font',
    'licenses',
  ),
  'times',
));

// Default

gulp.task('default', gulp.series(
  'build',
  gulp.parallel(
    'watch',
    'server'
  )
));
