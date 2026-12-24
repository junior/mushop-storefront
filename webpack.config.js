const path = require('path');

const buildDir = path.resolve(__dirname, 'build');

/**
 * This config is extended by gulp
 */
module.exports = {
  entry: {
    app: ['./src/scripts/app.js'],
    uikit: ['./src/scripts/uikit.js'],
  },
  output: {
    path: buildDir,
    publicPath: '/',
    filename: "scripts/[name].js",
  },
  // optimization: {
  //   usedExports: true,
  // },
  resolve: {
    extensions: [ ".js" ],
  },
  module: {
    rules: [
      {
        test: /\.(js)$/,
        exclude: /node_modules/,
        use: {
          loader: 'babel-loader',
          options: {
            presets: ['@babel/preset-env']
          }
        }
      },
    ]
  },
};
