// vite.config.js
import { defineConfig } from 'vite';
import { resolve } from 'path';
import { readFileSync, existsSync } from 'fs';
import FullReload from 'vite-plugin-full-reload';
import beautify from 'js-beautify';
import { glob } from 'glob';

// === СОЗДАНИЕ ВРЕМЕННОЙ МЕТКИ ===
const BUILD_TIMESTAMP = (function () {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = now.getFullYear();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  return `${day}.${month}.${year}T${hours}-${minutes}-${seconds}`;
})();

// === ОБРАБОТКА BUILD РЕЖИМА С ОПТИМИЗАЦИЕЙ КАРТИНОК И БЕЗ ===
// Определяем, нужно ли оптимизировать изображения
const shouldOptimizeImages = process.env.NO_IMG_OPT !== 'true';
const getImageminPlugin = async () => {
  if (!shouldOptimizeImages) return null;
  const { default: viteImagemin } = await import('vite-plugin-imagemin');
  return viteImagemin({
    gifsicle: { optimizationLevel: 3 },
    optipng: { optimizationLevel: 7 },
    mozjpeg: { quality: 85 },
    pngquant: { quality: [0.7, 0.9], speed: 4 },
    svgo: {
      plugins: [
        { name: 'removeViewBox', active: false },
        { name: 'removeEmptyAttrs', active: true },
      ],
    },
  });
};

// === ПЛАГИНЫ ===
// КАСТОМНЫЕ

// Функция для автоматического поиска всех HTML файлов для Сборки
async function getHtmlInputs() {
  const htmlFiles = await glob('src/*.html');
  const inputs = {};

  htmlFiles.forEach((file) => {
    // Создаем ключ из имени файла (без расширения и пути)
    const key = file.replace('src/', '').replace('.html', '');
    inputs[key] = file;
  });

  return inputs;
}

// Плагин для обработки HTML инклудов
function smartHtmlIncludePlugin() {
  // Функция для рекурсивной обработки инклудов
  const processIncludes = (html, filePath) => {
    const includeRegex = /<include\s+src="([^"]+)"\s*><\/include>/g;

    return html.replace(includeRegex, (match, srcPath) => {
      const cleanPath = srcPath.startsWith('/') ? srcPath.slice(1) : srcPath;

      // Несколько возможных путей
      const possiblePaths = [
        resolve('src', cleanPath),
        resolve(filePath, '..', cleanPath),
        resolve('src', 'components', cleanPath),
      ];

      for (const filePath of possiblePaths) {
        if (existsSync(filePath)) {
          let content = readFileSync(filePath, 'utf-8');

          // Рекурсивная обработка вложенных инклудов
          content = processIncludes(content, filePath);

          return content;
        }
      }

      console.warn(`Include file not found: ${srcPath}`);
      return match;
    });
  };

  return {
    name: 'smart-html-include',

    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (!ctx.filename) return html;
        return processIncludes(html, ctx.filename);
      },
    },

    generateBundle(options, bundle) {
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (fileName.endsWith('.html') && chunk.type === 'asset') {
          const source = chunk.source.toString();
          const filePath = resolve('src', fileName);
          chunk.source = processIncludes(source, filePath);
        }
      }
    },
  };
}

// Плагин для удаления ВСЕХ комментариев (включая лицензионные) из собранного
function removeCssComments() {
  return {
    name: 'remove-css-comments',
    generateBundle(options, bundle) {
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (fileName.endsWith('.css') && chunk.type === 'asset') {
          chunk.source = chunk.source
            .toString()
            .replace(/\/\*[\s\S]*?\*\//g, '');
        }
      }
    },
  };
}

// УСТАНОВЛЕННЫЕ

// Плагин для форматирования HTML в режиме build
function formatHtml() {
  return {
    name: 'format-html',
    apply: 'build',
    transformIndexHtml(html) {
      const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '');

      // Форматируем HTML
      const formatted = beautify.html(withoutComments, {
        // === ОСНОВНЫЕ НАСТРОЙКИ ОТСТУПОВ ===
        indent_size: 2, // Размер отступа в пробелах (2 пробела на уровень вложенности)
        indent_char: ' ', // Символ для отступов (пробел, а не табы)
        indent_with_tabs: false, // Не использовать табы для отступов (только пробелы)

        // === НАСТРОЙКИ ПЕРЕНОСОВ СТРОК ===
        eol: '\n', // Символ конца строки (Unix-style \n)

        // === УПРАВЛЕНИЕ СТРУКТУРОЙ И ПУСТЫМИ СТРОКАМИ ===
        preserve_newlines: false, // Не сохранять существующие пустые строки (минификация)
        max_preserve_newlines: 0, // Максимум 0 пустых строк подряд (полная минификация)

        // === СТРУКТУРА И ВЛОЖЕННОСТЬ ТЕГОВ ===
        indent_inner_html: true, // Делать отступы для содержимого внутри тегов
        indent_level: 0, // Начальный уровень вложенности (0 = с начала)

        // === ФОРМАТИРОВАНИЕ АТРИБУТОВ ===
        wrap_attributes: 'auto', // Автоматически переносить длинные списки атрибутов
        wrap_attributes_indent_size: 2, // Отступ для перенесенных атрибутов (2 пробела)

        // === ТЕГИ, КОТОРЫЕ НЕ НУЖНО ФОРМАТИРОВАТЬ ===
        unformatted: ['code', 'pre', 'textarea'], // Теги, содержимое которых сохранять без изменений

        // === ДОПОЛНИТЕЛЬНЫЕ НАСТРОЙКИ ===
        extra_liners: [], // Теги, после которых НЕ добавлять пустые строки
        indent_scripts: 'normal', // Форматировать содержимое тегов <script> как обычный код
      });

      // Убирать пробелы вокруг текста, сохраняя структуру HTML
      return formatted.replace(/>[ \t]+([^<\n]+?)[ \t]+</g, '>$1<');
    },
  };
}

// === КОНФИГ VITE ===
export default defineConfig(async () => {
  const imageminPlugin = await getImageminPlugin();
  const htmlInputs = await getHtmlInputs();

  return {
    plugins: [
      smartHtmlIncludePlugin(),
      FullReload(['src/**/*']),
      formatHtml(),
      removeCssComments(),
      ...(imageminPlugin ? [imageminPlugin] : []),
    ],
    server: {
      host: '0.0.0.0',
      watch: {
        include: ['src/components/**/*.html'],
      },
    },
    root: 'src',
    publicDir: 'public',
    build: {
      outDir: '../dist',
      emptyOutDir: true,
      minify: 'terser',
      terserOptions: {
        format: {
          comments: false,
        },
      },
      rollupOptions: {
        input: htmlInputs,
        output: {
          entryFileNames: `assets/js/app.min.${BUILD_TIMESTAMP}.js`,
          chunkFileNames: `assets/js/chunk.[name].${BUILD_TIMESTAMP}.js`,
          assetFileNames: (assetInfo) => {
            if (assetInfo.name.endsWith('.css')) {
              return `assets/css/app.min.${BUILD_TIMESTAMP}.css`;
            }
            if (/\.(jpe?g|png|gif|svg)$/i.test(assetInfo.name)) {
              return 'assets/images/[name][extname]';
            }
            if (/\.(woff|woff2|eot|ttf|otf)$/i.test(assetInfo.name)) {
              return 'assets/fonts/[name][extname]';
            }
            return 'assets/other/[name][extname]';
          },
        },
      },
    },
    css: {
      preprocessorOptions: {
        scss: {
          api: 'modern-compiler',
        },
      },
      minify: true,
    },
  };
});
