// ==UserScript==
// @name         Books to Scrape - CSV Exporter
// @namespace    http://tampermonkey.net/
// @version      4.0
// @description  Exporta categories.csv e books.csv a partir da pagina atual do books.toscrape.com
// @author       You
// @match        https://books.toscrape.com/*
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // ─── Requisito 1: roda APENAS em https://books.toscrape.com/ ─────────────────
    // Garantido pelo @match acima. Checagem extra por segurança:
    if (!window.location.href.startsWith('https://books.toscrape.com/')) return;

    // ─── Helpers ──────────────────────────────────────────────────────────────────

    // Resolve qualquer href relativo usando a URL atual da página como base.
    // Isso garante URLs absolutas e corretas independente da profundidade do caminho.
    function toAbsoluteUrl(href) {
        if (!href) return '';
        if (href.startsWith('http')) return href;
        return new URL(href, window.location.href).href;
    }

    function cleanText(t) {
        return (t || '').replace(/\s+/g, ' ').trim();
    }

    function ratingToNumber(ratingEl) {
        if (!ratingEl) return 0;
        var map = { One: 1, Two: 2, Three: 3, Four: 4, Five: 5 };
        var word = '';
        ratingEl.classList.forEach(function (c) {
            if (c !== 'star-rating') word = c;
        });
        return map[word] || 0;
    }

    function escapeCsv(value) {
        var s = String(value === null || value === undefined ? '' : value);
        if (s.indexOf(',') !== -1 || s.indexOf('"') !== -1 || s.indexOf('\n') !== -1) {
            return '"' + s.replace(/"/g, '""') + '"';
        }
        return s;
    }

    function toCsvString(rows) {
        return rows.map(function (row) {
            return row.map(escapeCsv).join(',');
        }).join('\n');
    }

    function downloadFile(filename, content) {
        var blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 1000);
    }

    // ─── Output 1: categories.csv ─────────────────────────────────────────────────
    // Colunas: category_name | category_url | is_current_category

    function buildCategoriesCsv() {
        var rows = [['category_name', 'category_url', 'is_current_category']];
        var currentUrl = window.location.href.replace(/\/$/, '').toLowerCase();

        document.querySelectorAll('.side_categories ul li a').forEach(function (a) {
            var name = cleanText(a.textContent);
            var url  = toAbsoluteUrl(a.getAttribute('href'));

            // Detecta categoria ativa:
            // - pela classe CSS "active" no <li> pai, OU
            // - comparando a URL resolvida com a página atual
            var li = a.closest('li');
            var isCurrent = (li && li.classList.contains('active'))
                         || (url.replace(/\/$/, '').toLowerCase() === currentUrl);

            rows.push([name, url, isCurrent]);
        });

        return rows;
    }

    // ─── Output 2: books.csv ──────────────────────────────────────────────────────
    // Colunas: category_name | book_title | price | currency | availability | rating | book_url | image_url

    function getCurrentCategoryName() {
        // Pega do breadcrumb: Home > Books > <NomeCategoria>
        var crumbs = document.querySelectorAll('.breadcrumb li');
        if (crumbs.length >= 3) {
            return cleanText(crumbs[crumbs.length - 1].textContent);
        }
        var h1 = document.querySelector('.page-header h1');
        return h1 ? cleanText(h1.textContent) : '';
    }

    function buildBooksCsv() {
        var rows = [['category_name', 'book_title', 'price', 'currency', 'availability', 'rating', 'book_url', 'image_url']];
        var categoryName = getCurrentCategoryName();

        document.querySelectorAll('article.product_pod').forEach(function (article) {
            // book_title
            var titleEl = article.querySelector('h3 a');
            var bookTitle = cleanText(titleEl ? (titleEl.getAttribute('title') || titleEl.textContent) : '');

            // book_url
            var bookUrl = toAbsoluteUrl(titleEl ? titleEl.getAttribute('href') : '');

            // image_url
            var imgEl = article.querySelector('img.thumbnail');
            var imageUrl = toAbsoluteUrl(imgEl ? imgEl.getAttribute('src') : '');

            // price + currency  (ex: "Â£39.25" → price=39.25, currency=GBP)
            var priceRaw = cleanText((article.querySelector('.price_color') || {}).textContent || '');
            var priceMatch = priceRaw.match(/([^0-9]*)([0-9]+(?:\.[0-9]+)?)/);
            var symbol = priceMatch ? priceMatch[1].trim() : '';
            var price  = priceMatch ? priceMatch[2] : '';
            var currencyMap = { '\u00a3': 'GBP', 'Â£': 'GBP', '$': 'USD', '\u20ac': 'EUR' };
            var currency = currencyMap[symbol] || 'GBP'; // fallback GBP (site usa libras)

            // availability
            var availability = cleanText((article.querySelector('.availability') || {}).textContent || '');

            // rating (número 1-5)
            var rating = ratingToNumber(article.querySelector('.star-rating'));

            rows.push([categoryName, bookTitle, price, currency, availability, rating, bookUrl, imageUrl]);
        });

        return rows;
    }

    // ─── Execução principal ───────────────────────────────────────────────────────

    function runExport() {
        var catRows  = buildCategoriesCsv();
        var bookRows = buildBooksCsv();

        if (catRows.length <= 1) {
            alert('Nenhuma categoria encontrada na sidebar.\nVerifique se esta em books.toscrape.com');
            return;
        }
        if (bookRows.length <= 1) {
            alert('Nenhum livro encontrado.\nNavegue ate uma pagina de categoria e tente novamente.');
            return;
        }

        // Download dos dois arquivos com pequeno intervalo para o navegador não bloquear
        downloadFile('categories.csv', toCsvString(catRows));
        setTimeout(function () {
            downloadFile('books.csv', toCsvString(bookRows));
            alert(
                'Exportacao concluida!\n\n' +
                'categories.csv → ' + (catRows.length - 1) + ' categorias\n' +
                'books.csv      → ' + (bookRows.length - 1) + ' livros'
            );
        }, 700);
    }

    // ─── Requisito 2: execução manual via menu do TamperMonkey ───────────────────
    GM_registerMenuCommand('Exportar CSV (categories + books)', runExport);

    // ─── Botão flutuante como atalho visual ───────────────────────────────────────
    var btn = document.createElement('button');
    btn.textContent = 'Exportar CSV';
    btn.style.cssText = [
        'position:fixed',
        'bottom:24px',
        'right:24px',
        'z-index:2147483647',
        'padding:10px 20px',
        'background:#2c7be5',
        'color:#fff',
        'border:none',
        'border-radius:8px',
        'font-size:14px',
        'font-weight:bold',
        'cursor:pointer',
        'box-shadow:0 4px 14px rgba(0,0,0,0.25)',
        'font-family:Arial,sans-serif',
        'line-height:1'
    ].join(';');
    btn.onmouseover = function () { btn.style.background = '#1a68d1'; };
    btn.onmouseout = function () { btn.style.background = '#2c7be5'; };
    btn.onclick = runExport;
    document.body.appendChild(btn);

})();
