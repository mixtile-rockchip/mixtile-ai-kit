(() => {
    'use strict';

    const toolkit = 'https://github.com/airockchip/rknn-toolkit2';
    const zoo = 'https://github.com/airockchip/rknn_model_zoo';
    const llm = 'https://github.com/airockchip/rknn-llm';
    const mixtileOs = 'https://github.com/mixtile-rockchip/mixtile-os';
    const rk3588 = 'https://www.rock-chips.com/a/en/products/RK35_Series/2022/0926/1660.html';
    const versions = ['2.5.0', '2.3.2'];
    const {t} = window.sdkLocale;
    const groups = {
        foundations: ['平台与工具链', 'Platform & tools', 'chip'],
        models: ['模型与部署', 'Models & deployment', 'cube'],
        interfaces: ['SDK 与服务', 'SDKs & services', 'code'],
        examples: ['应用示例', 'Examples', 'layers'],
    };
    const platformLinks = {
        '#examples': ['应用示例', 'AI examples'], '#device': ['设备监控', 'Device Monitor'],
        '#tasks': ['任务中心', 'Task Center'], '#convert': ['模型转换', 'Model Converter'], '#examples/image-detection': ['图片目标检测', 'Image object detection'],
        '#api': ['API 调试', 'API Explorer'], '#sdk': ['SDK 快速上手', 'SDK Quick Start'],
        '#examples/vision': ['视觉应用', 'Vision'], '#examples/audio': ['音频应用', 'Audio'],
        '#examples/language': ['语言应用', 'Language'], '/openapi.json':['OpenAPI 规范', 'OpenAPI specification'],
    };
    function icon(id) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('class','ui-icon');
        svg.setAttribute('aria-hidden','true');
        const use = document.createElementNS(ns, 'use');
        use.setAttribute('href', '/assets/icons.svg#' + id);
        svg.append(use);
        return svg;
    }
    const articles = [
        ['deploy', 'foundations', '容器安装与首次推理', 'Install and run your first example', 'Ubuntu · ARM64',
            'Rockchip RKNN Toolkit2', toolkit, 'bsp', '#sdk'],
        ['video-benchmark', 'interfaces', '多路视频性能测试', 'Video performance testing', 'H.264',
            'Rockchip Model Zoo', zoo, 'adapter', '#tasks'],
        ['adapter', 'interfaces', 'C++ 视频模型适配器', 'C++ video model adapter', 'SDK · C++17',
            'Rockchip RKNN Runtime', toolkit, 'cpp-sdk', '#sdk'],
        ['delivery', 'foundations', '在容器外使用 SDK', 'Use the SDK outside Docker', 'C/C++ · HTTP',
            'Rockchip RKNN Toolkit2', toolkit, 'deploy', '#sdk'],
        ['hardware', 'foundations', 'RK3588 硬件开发手册', 'RK3588 hardware guide', 'RK3588',
            'Rockchip RK3588 SoC', rk3588, 'bsp', '#device'],
        ['bsp', 'foundations', 'BSP 与系统镜像', 'BSP and system images', 'Mixtile OS BSP',
            'Mixtile OS GitHub', mixtileOs, 'hardware', '#device',
            [['Mixtile OS build instructions', `${mixtileOs}#build-from-source`],
                ['Mixtile OS Releases', `${mixtileOs}/releases/latest`]]],
        ['toolkit', 'foundations', 'RKNN Toolkit2 安装指南', 'Install RKNN Toolkit2', 'RKNN Toolkit2',
            'Rockchip RKNN Toolkit2', `${toolkit}/tree/v{{sdk}}/rknn-toolkit2`, 'convert', '#convert'],
        ['runtime', 'foundations', 'RKNN Runtime C/C++ API', 'RKNN Runtime C/C++ API', 'RKNN Runtime',
            'Rockchip rknn_api.h', `${toolkit}/blob/v{{sdk}}/rknpu2/runtime/Linux/librknn_api/include/rknn_api.h`, 'cpp-sdk', '#api'],
        ['convert', 'models', 'ONNX 转 RKNN 操作指南', 'Convert ONNX to RKNN', 'RKNN Toolkit2',
            'Rockchip ONNX examples', `${toolkit}/tree/v{{sdk}}/rknn-toolkit2/examples/onnx`, 'quantize', '#convert'],
        ['quantize', 'models', 'INT8 量化指南', 'INT8 quantization guide', 'RKNN Toolkit2',
            'Rockchip RKNN Toolkit2 releases', `${toolkit}/releases/tag/v{{sdk}}`, 'convert', '#convert'],
        ['yolo26', 'models', 'YOLO26 部署指南', 'Deploy YOLO26', 'RKNN Model Zoo v2.5.0',
            'Rockchip YOLO26 example', `${zoo}/tree/v2.5.0/examples/yolo26`, 'services', '#examples/image-detection'],
        ['rkllm', 'models', 'RKLLM 部署指南', 'Deploy RKLLM', 'RKLLM Runtime v1.3.1',
            'Rockchip RKNN-LLM v1.3.1', `${llm}/releases/tag/release-v1.3.1`, 'rest', '/openapi.json'],
        ['python-sdk', 'interfaces', 'Python SDK', 'Python SDK', 'RKNN Toolkit Lite2',
            'Rockchip RKNN Toolkit Lite2 examples', `${toolkit}/tree/v{{sdk}}/rknn-toolkit-lite2/examples`, 'rest', '#api'],
        ['cpp-sdk', 'interfaces', 'C++ SDK', 'C++ SDK', 'RKNN Runtime',
            'Rockchip build & deployment examples', `${zoo}/tree/v{{sdk}}/examples/mobilenet`, 'runtime', '#convert'],
        ['rest', 'interfaces', 'REST API 文档', 'REST API reference', 'OpenAPI 3.1',
            'OpenAPI JSON', '/openapi.json', 'services', '#api'],
        ['services', 'interfaces', '常驻推理服务开发指南', 'Persistent inference services', 'RKNN / RKLLM',
            'Rockchip RKLLM server demo', `${llm}/tree/release-v1.3.1/examples/rkllm_server_demo`, 'rest', '#api'],
    ];
    articles.push(...[
        ["example-image-detection", "examples", "图片目标检测", "Image object detection", "YOLO26s FP16", "Vision", "#examples/image-detection", "deploy", "#examples/vision"],
        ["example-classification", "examples", "图像分类", "Image classification", "MobileNetV2 FP16", "Vision", "#examples/classification", "deploy", "#examples/vision"],
        ["example-video", "examples", "多路视频目标检测", "Multi-stream object detection", "YOLOv5s", "AI Examples", "#examples/video", "deploy", "#examples/vision"],
        ["example-asr", "examples", "中英流式语音转写", "Streaming speech transcription", "Zipformer", "AI Examples", "#examples/asr", "deploy", "#examples/audio"],
        ["example-recordings", "examples", "多语种录音转写", "Multilingual recording transcription", "SenseVoice Small", "AI Examples", "#examples/recordings", "deploy", "#examples/audio"],
        ["example-tts", "examples", "语音合成", "Speech synthesis", "Piper Lessac", "AI Examples", "#examples/tts", "deploy", "#examples/audio"],
        ["example-depth", "examples", "单目深度估计", "Monocular depth estimation", "Depth Anything V2 Small", "AI Examples", "#examples/depth", "deploy", "#examples/vision"],
        ["example-grounding", "examples", "开放词汇目标检测", "Open-vocabulary object detection", "Qwen3.5-0.8B W8A8", "AI Examples", "#examples/grounding", "deploy", "#examples/vision"],
        ["example-pose", "examples", "多人姿态估计", "Multi-person pose estimation", "YOLOv8n-pose", "AI Examples", "#examples/pose", "deploy", "#examples/vision"],
        ["example-segmentation", "examples", "实例分割", "Instance segmentation", "YOLOv8s-seg", "AI Examples", "#examples/segmentation", "deploy", "#examples/vision"],
        ["example-ocr", "examples", "文字检测与识别", "Text detection and recognition", "PP-OCRv4", "AI Examples", "#examples/ocr", "deploy", "#examples/vision"],
        ["example-translate", "examples", "中英短句翻译", "English–Chinese translation", "Qwen2.5-0.5B", "AI Examples", "#examples/translate", "deploy", "#examples/language"],
        ["example-chat", "examples", "大模型对话", "LLM Chat", "Qwen2.5-0.5B", "AI Examples", "#examples/chat", "deploy", "#examples/language"],
        ["example-embedding", "examples", "文本向量化", "Text embeddings", "all-MiniLM-L6-v2", "AI Examples", "#examples/embedding", "deploy", "#examples/language"],
        ["example-rerank", "examples", "文本重排", "Document reranking", "Qwen2.5-0.5B-Instruct", "AI Examples", "#examples/rerank", "deploy", "#examples/language"]
    ]);
    window.sdkDocIndex = articles.map(([id, group, title, english, keywords]) =>
        ({title, english, keywords: [title, english, keywords].join(' '), href: '?doc=' + encodeURIComponent(id) + '#docs'}));
    const articleById = new Map(articles.map(article => [article[0], article]));
    const translations = {
        zh: {
            title: '开发文档', intro: '多平台 SDK、系统部署与端侧推理', language: '语言', version: 'Rockchip SDK',
            navigation: '文档分类', search: '搜索标题或正文', noResults: '找不到匹配的文档。', toc: '本页目录',
            reference: '版本与来源', related: '相关 API 与指南', openapi: 'OpenAPI 规范',
            loading: '正在加载文档…', failed: '无法加载文档。', retry: '重试', copy: '复制', copied: '已复制',
            copyError: '请选择并手动复制', legacy: 'YOLO26 从 Model Zoo 2.4.2 起提供。此文的示例使用 2.5.0。',
            showCurrent: '切换到 2.5.0', previous:'上一篇', next:'下一篇', expand:'专注阅读', close:'退出专注',
            link:'复制链接', wrap:'自动换行', results:'条结果', tryExample:'打开示例', top:'返回顶部',
        },
        en: {
            title: 'Documentation', intro: 'Multi-platform SDK, deployment and on-device inference',
            language: 'Language', version: 'Rockchip SDK', navigation: 'Browse docs', search: 'Search docs',
            noResults: 'No matching documents.', toc: 'On this page', reference: 'Version & sources', related: 'Related APIs & guides',
            openapi: 'OpenAPI specification', loading: 'Loading documentation…',
            failed: 'Could not load the document.', retry: 'Retry', copy: 'Copy', copied: 'Copied',
            copyError: 'Select and copy the text manually', legacy: 'YOLO26 was added in Model Zoo 2.4.2. This guide uses 2.5.0.',
            showCurrent: 'Switch to 2.5.0', previous:'Previous', next:'Next', expand:'Focus mode', close:'Exit focus',
            link:'Copy link', wrap:'Wrap lines', results:'results', tryExample:'Open example', top:'Back to top',
        },
    };
    const cachedMarkdown = new Map();
    let rendererPromise;
    let center;

    function element(tag, className, text) {
        const result = document.createElement(tag);
        if (className) result.className = className;
        if (text) result.textContent = text;
        return result;
    }

    function storeSetting(name, value) {
        try {
            localStorage.setItem(`ai-docs-${name}`, value);
        } catch {
            // The document remains usable with browser storage disabled.
        }
    }

    function setting(name) {
        try {
            return localStorage.getItem(`ai-docs-${name}`);
        } catch {
            return null;
        }
    }

    function markdownFor(language, id) {
        const key = `${language}/${id}`;
        if (!cachedMarkdown.has(key)) {
            cachedMarkdown.set(key, fetch(`/assets/sdk-docs/${key}.md?v=desktop1`).then(response => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.text();
            }).catch(error => {
                cachedMarkdown.delete(key);
                throw error;
            }));
        }
        return cachedMarkdown.get(key);
    }

    function markdownRenderer() {
        if (!rendererPromise) {
            rendererPromise = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = '/assets/vendor/markdown-it-15.0.3.min.js';
                script.onload = () => {
                    if (typeof window.markdownit !== 'function') {
                        reject(new Error('Markdown renderer unavailable'));
                        return;
                    }
                    resolve(window.markdownit({ html: false }));
                };
                script.onerror = reject;
                document.head.append(script);
            }).catch(error => {
                rendererPromise = undefined;
                throw error;
            });
        }
        return rendererPromise;
    }

    function link(text, url) {
        const result = element('a', 'sdk-docs-link', text);
        result.href = url;
        if (url.startsWith('https://')) {
            result.target = '_blank';
            result.rel = 'noopener noreferrer';
        }
        return result;
    }

    function docsUrl(id, anchor) {
        const url = new URL(location.href);
        url.searchParams.set('doc', id);
        if (anchor) url.searchParams.set('section', anchor);
        else url.searchParams.delete('section');
        url.hash = 'docs';
        return url;
    }

    function docsLink(text, id, onClick, anchor) {
        const url = docsUrl(id, anchor);
        const result = link(text, url.pathname + url.search + url.hash);
        result.addEventListener('click', event => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onClick();
        });
        return result;
    }

    async function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            try {
                await navigator.clipboard.writeText(text);
                return;
            } catch {
                // Some browsers deny clipboard access but support copying a selected field.
            }
        }
        const field = element('textarea', 'sdk-docs-copy-field');
        const previousFocus = document.activeElement;
        field.value = text;
        document.body.append(field);
        field.select();
        try {
            if (!document.execCommand('copy')) throw new Error('Clipboard unavailable');
        } finally {
            field.remove();
            previousFocus?.focus({preventScroll:true});
        }
    }

    function copyButton(text, labels, content, glyph = 'copy') {
        const copy = element('button', 'sdk-docs-copy');
        copy.type = 'button';
        copy.setAttribute('aria-live', 'polite');
        copy.replaceChildren(icon(glyph), text);
        let reset;
        copy.onclick = async () => {
            clearTimeout(reset);
            try {
                await copyText(content());
                copy.dataset.feedback='success';
                copy.replaceChildren(icon('check'), labels.copied);
            } catch {
                copy.dataset.feedback='error';
                copy.textContent = labels.copyError;
            }
            reset = setTimeout(() => {
                delete copy.dataset.feedback;
                copy.replaceChildren(icon(glyph),text);
            },1700);
        };
        return copy;
    }

    function addCodeControls(article, labels) {
        for (const block of article.querySelectorAll('pre')) {
            const code = block.querySelector('code');
            if (!code) continue;
            const language = code.className.match(/\blanguage-([\w+-]+)/)?.[1] || 'text';
            const shell = element('div', 'sdk-docs-code');
            const toolbar = element('div', 'sdk-docs-codebar');
            const raw = code.textContent;
            const copy = copyButton(labels.copy, labels, () => raw);
            if (language !== 'text' && window.hljs?.getLanguage(language)) {
                code.innerHTML = window.hljs.highlight(raw,{language,ignoreIllegals:true}).value;
            }
            const wrap = element('button', 'sdk-docs-copy');
            wrap.type = 'button';
            wrap.title = labels.wrap;
            wrap.setAttribute('aria-label',labels.wrap);
            wrap.setAttribute('aria-pressed','false');
            wrap.append(icon('wrap-text'));
            wrap.onclick = () => wrap.setAttribute('aria-pressed', String(block.classList.toggle('docs-wrap')));
            const lang = element('span', '', ({cpp:'C++',python:'Python',bash:'Bash',sh:'Shell',text:t('文本','Text')})[language] || language);
            lang.prepend(icon('terminal'));
            toolbar.append(lang, wrap, copy);
            block.replaceWith(shell);
            shell.append(toolbar, block);
        }
        for (const table of article.querySelectorAll('table')) {
            const wrap = element('div', 'sdk-docs-table');
            table.replaceWith(wrap);
            wrap.append(table);
        }
    }

    class DocsCenter {
        constructor(host) {
            this.host = host;
            this.language = window.sdkLocale.get();
            this.closed = new Set(['examples']);
            this.reading = false;
            this.visibleAnchor = null;
            window.sdkLocale.subscribe(value => {
                this.language = value;
                const anchor = this.visibleAnchor;
                this.renderFrame();
                if (!this.host.classList.contains('hidden')) {
                    this.showArticle(this.current, anchor, Boolean(anchor));
                }
            });
            window.addEventListener('popstate', () => {
                if (location.hash === '#docs') this.showFromLocation();
            });
            window.addEventListener('scroll', () => {
                if (this.tracking || this.host.classList.contains('hidden')) return;
                this.tracking = requestAnimationFrame(() => {
                    this.tracking = 0;
                    this.trackHeadings();
                });
            }, {passive:true});
            document.addEventListener('keydown', event => {
                if (location.hash !== '#docs' || document.querySelector('dialog[open]') || event.ctrlKey || event.metaKey || event.altKey) return;
                if (event.key === '/' && !event.target.matches('input,select,textarea,[contenteditable]')) {
                    event.preventDefault();
                    if (this.reading) this.focusMode(false);
                    this.search.focus();
                } else if (event.key === 'Escape' && this.reading) this.focusMode(false);
            });
            this.version = versions.includes(setting('version')) ? setting('version') : versions[0];
            this.current = articles[0];
            this.query = '';
            this.mobileNavigationOpen = false;
            this.renderCount = 0;
            this.renderFrame();
        }

        get labels() {
            return translations[this.language];
        }

        title(article) {
            return article[this.language === 'zh' ? 2 : 3];
        }

        renderFrame() {
            const heading = element('header', 'sdk-docs-header');
            const headingBody = element('div', 'sdk-docs-heading');
            const headingCopy = element('div', 'sdk-docs-heading-copy');
            headingCopy.append(element('h1', '', this.labels.title), element('p', '', this.labels.intro));
            headingBody.append(headingCopy);
            const settings = element('div', 'sdk-docs-settings');
            settings.append(
                this.selectSetting(this.labels.version, versions.map(version => [version, `v${version}`]), this.version, value => {
                    this.version = value;
                    storeSetting('version', value);
                    this.showFromLocation();
                }),
            );
            this.focusButton = element('button','btn docs-focus');
            this.focusButton.type = 'button';
            this.focusMode(this.reading);
            this.focusButton.onclick = () => this.focusMode(!this.reading);
            settings.append(this.focusButton);
            heading.append(headingBody, settings);

            const layout = element('div', 'sdk-docs-layout');
            this.sidebar = element('aside', 'sdk-docs-sidebar');
            const searchRow = element('div', 'sdk-docs-search-row');
            const search = element('input', 'sdk-docs-search');
            search.type = 'search';
            search.placeholder = this.labels.search;
            search.value = this.query;
            search.setAttribute('aria-label', this.labels.search);
            search.addEventListener('input', () => {
                this.query = search.value;
                this.renderNavigation();
                window.clearTimeout(this.searchTimer);
                if (this.query.trim()) {
                    this.setMobileNavigation(true);
                    this.searchTimer = window.setTimeout(() => this.indexContent(this.language), 160);
                }
            });
            this.navigation = element('nav', 'sdk-docs-nav');
            this.navigation.id = 'sdk-docs-nav';
            this.navigation.setAttribute('aria-label', this.labels.navigation);
            this.navigationToggle = element('button', 'sdk-docs-navigation-toggle', this.labels.navigation);
            this.navigationToggle.type = 'button';
            this.navigationToggle.setAttribute('aria-controls', this.navigation.id);
            this.navigationToggle.addEventListener('click', () => this.setMobileNavigation(!this.mobileNavigationOpen));
            this.setMobileNavigation(this.mobileNavigationOpen);
            this.search = search;
            const field = element('div','docs-search-field');
            field.append(icon('search'),search,element('kbd','','/'));
            searchRow.append(field, this.navigationToggle);
            search.addEventListener('keydown', event => {
                if (event.isComposing) return;
                if (event.key === 'Enter' && this.query.trim()) this.navigation.querySelector('a')?.click();
                if (event.key === 'Escape') this.setMobileNavigation(false);
            });
            this.sidebar.append(searchRow, this.navigation);

            this.article = element('article', 'sdk-docs-article');
            this.article.tabIndex = -1;
            this.article.setAttribute('aria-live', 'polite');
            this.reference = element('aside', 'sdk-docs-reference');
            layout.append(this.sidebar, this.article, this.reference);
            this.host.replaceChildren(heading, layout);
            this.host.lang = this.language === 'zh' ? 'zh-CN' : 'en';
            this.renderNavigation();
            if (this.query.trim()) this.indexContent(this.language);
        }

        focusMode(on) {
            this.reading = on;
            this.host.classList.toggle('docs-reading', on);
            this.focusButton.setAttribute('aria-pressed', String(on));
            this.focusButton.replaceChildren(icon(on?'minimize-2':'maximize-2'), on?this.labels.close:this.labels.expand);
        }

        trackHeadings() {
            if (!this.sections?.length || this.host.classList.contains('hidden')) return;
            const last = document.documentElement.scrollHeight - window.innerHeight - window.scrollY <= 2;
            const current = last ? this.sections.at(-1) : this.sections.filter(({heading}) => heading.getBoundingClientRect().top < 130).at(-1);
            this.visibleAnchor = current?.heading.id || null;
            for (const row of this.sections) {
                if (row === (current || this.sections[0])) row.link.setAttribute('aria-current','location');
                else row.link.removeAttribute('aria-current');
            }
        }

        setMobileNavigation(open) {
            this.mobileNavigationOpen = open;
            this.sidebar.classList.toggle('is-expanded', open);
            this.navigationToggle.setAttribute('aria-expanded', String(open));
        }

        selectSetting(label, options, current, onChange) {
            const field = element('label', 'sdk-docs-setting', label);
            const select = element('select');
            for (const [value, text] of options) {
                const option = element('option', '', text);
                option.value = value;
                select.append(option);
            }
            select.value = current;
            select.addEventListener('change', () => onChange(select.value));
            field.append(select);
            return field;
        }

        async indexContent(language) {
            if (this.index?.language !== language) {
                const entries = await Promise.all(articles.map(async ([id]) => {
                    try {
                        return [id, (await markdownFor(language, id)).toLowerCase()];
                    } catch {
                        return [id, ''];
                    }
                }));
                if (language !== this.language) return;
                this.index = { language, content: new Map(entries) };
            }
            this.renderNavigation();
        }

        renderNavigation() {
            const terms = this.query.toLowerCase().trim().split(/\s+/).filter(Boolean);
            const contentIndex = this.index?.language === this.language ? this.index.content : null;
            const before = this.navigation.scrollTop;
            this.navigation.replaceChildren();
            for (const [group, titles] of Object.entries(groups)) {
                const results = articles.filter(article => {
                    if (article[1] !== group) return false;
                    const indexText = `${article.slice(0, 5).join(' ')} ${contentIndex?.get(article[0]) || ''}`.toLowerCase();
                    return terms.every(term => indexText.includes(term));
                });
                if (!results.length) continue;
                const details = element('details', 'sdk-docs-group');
                details.open = terms.length > 0 || !this.closed.has(group);
                details.addEventListener('toggle', () => {
                    if (terms.length || !details.isConnected) return;
                    if (details.open) this.closed.delete(group);
                    else this.closed.add(group);
                });
                const summary = element('summary', '');
                summary.append(icon(titles[2]), element('span','',t(...titles)),element('small','',String(results.length)));
                details.append(summary);
                const list = element('ul');
                for (const article of results) {
                    const id = article[0];
                    const item = element('li');
                    const pageLink = docsLink(this.title(article), id, () => this.navigate(id));
                    if (id === this.current[0]) pageLink.setAttribute('aria-current', 'page');
                    item.append(pageLink);
                    list.append(item);
                }
                details.append(list);
                this.navigation.append(details);
            }
            if (!this.navigation.children.length) {
                this.navigation.append(element('p', 'sdk-docs-empty', this.labels.noResults));
            } else if (terms.length) {
                const total = this.navigation.querySelectorAll('a').length;
                this.navigation.prepend(element('div','docs-result-count',total+' '+(total===1?t('条结果','result'):this.labels.results)));
            }
            if (!terms.length) this.navigation.scrollTop = before;
        }

        showFromLocation() {
            const uri = new URL(location.href);
            const article = articleById.get(uri.searchParams.get('doc')) || this.current;
            this.showArticle(article, uri.searchParams.get('section'), Boolean(uri.searchParams.get('section')));
        }

        navigate(id) {
            this.setMobileNavigation(false);
            if (location.href !== docsUrl(id).href) history.pushState(history.state, '', docsUrl(id));
            this.showArticle(articleById.get(id), null, true);
        }

        async showArticle(article, anchor, focusArticle) {
            this.current = article;
            this.sections = [];
            this.visibleAnchor = null;
            this.closed.delete(article[1]);
            const renderId = ++this.renderCount;
            const [id, , , , system, sourceName, source, related, api, additionalSources] = article;
            const labels = this.labels;
            this.renderNavigation();
            this.article.replaceChildren(element('p', 'sdk-docs-empty', labels.loading));
            this.article.setAttribute('aria-busy', 'true');
            this.reference.replaceChildren();

            try {
                const [renderer, markdown] = await Promise.all([markdownRenderer(), markdownFor(this.language, id)]);
                if (renderId !== this.renderCount) return;
                this.article.innerHTML = renderer.render(markdown.replaceAll('{{sdk}}', this.version));
                for (const sourceLink of this.article.querySelectorAll('a[href^="https://"]')) {
                    sourceLink.target = '_blank';
                    sourceLink.rel = 'noopener noreferrer';
                }
                const category = groups[article[1]];
                const tools = element('div','docs-article-tools');
                const context = element('span','docs-context',t(...category));
                context.prepend(icon(category[2]));
                tools.append(context,copyButton(labels.link,labels,()=>docsUrl(id,this.visibleAnchor).href,'link'));
                this.article.prepend(tools);
                if (id === 'yolo26' && this.version !== versions[0]) {
                    const notice = element('div', 'sdk-docs-version-note', labels.legacy);
                    const button = element('button', 'sdk-docs-copy', labels.showCurrent);
                    button.type = 'button';
                    button.addEventListener('click', () => {
                        this.version = versions[0];
                        storeSetting('version', this.version);
                        this.renderFrame();
                        this.showFromLocation();
                    });
                    notice.append(button);
                    this.article.querySelector('h1')?.after(notice);
                }
                addCodeControls(this.article, labels);
                const pager = element('nav','docs-pager');
                const index = articles.indexOf(article);
                for (const [offset, label] of [[-1,labels.previous],[1,labels.next]]) {
                    const dest = articles[index+offset];
                    if (!dest) continue;
                    const button = docsLink('', dest[0], () => this.navigate(dest[0]));
                    button.rel = offset < 0 ? 'prev' : 'next';
                    const arrow = icon(offset < 0 ? 'arrow-left' : 'arrow-right');
                    const caption = element('small','',label);
                    if (offset < 0) caption.prepend(arrow); else caption.append(arrow);
                    button.append(caption,element('span','',this.title(dest)));
                    pager.append(button);
                }
                this.article.append(pager);
                this.renderReference({ id, system, sourceName, source, related, api, anchor, additionalSources });
                if (focusArticle && !this.host.classList.contains('hidden')) {
                    this.article.focus({ preventScroll: true });
                    const target = this.article.querySelector(`#${CSS.escape(anchor || 'sdk-docs-start')}`) || this.article;
                    target.scrollIntoView({ block: 'start' });
                }
                requestAnimationFrame(() => {
                    if (renderId !== this.renderCount) return;
                    this.trackHeadings();
                    const active = this.navigation.querySelector('[aria-current=page]');
                    if (active && active.getBoundingClientRect().bottom > this.navigation.getBoundingClientRect().bottom)
                        this.navigation.scrollTop += active.getBoundingClientRect().top - this.navigation.getBoundingClientRect().top - 45;
                });
            } catch {
                if (renderId !== this.renderCount) return;
                const message = element('p', 'sdk-docs-empty', labels.failed);
                const retry = element('button', 'sdk-docs-copy', labels.retry);
                retry.type = 'button';
                retry.addEventListener('click', () => this.showArticle(article, anchor, focusArticle));
                this.article.replaceChildren(message, retry);
            } finally {
                if (renderId === this.renderCount) this.article.removeAttribute('aria-busy');
            }
        }

        renderReference({ id, system, sourceName, source, related, api, anchor: currentAnchor, additionalSources = [] }) {
            const outline = element('details', 'sdk-docs-outline');
            outline.open = window.matchMedia('(min-width: 1181px)').matches || Boolean(currentAnchor);
            outline.append(element('summary', 'sdk-docs-outline-title', this.labels.toc));
            const toc = element('nav', 'sdk-docs-toc');
            toc.setAttribute('aria-label', this.labels.toc);
            const headers = [...this.article.querySelectorAll('h2, h3')];
            for (const [index, heading] of headers.entries()) {
                const anchor = `sdk-docs-section-${index + 1}`;
                heading.id = anchor;
                heading.tabIndex = -1;
                const anchorLink = docsLink(heading.textContent, id, () => {
                    history.replaceState(history.state, '', docsUrl(id, anchor));
                    toc.querySelector('[aria-current="location"]')?.removeAttribute('aria-current');
                    anchorLink.setAttribute('aria-current', 'location');
                    heading.focus({ preventScroll: true });
                    heading.scrollIntoView({ block: 'start' });
                }, anchor);
                if (anchor === currentAnchor) anchorLink.setAttribute('aria-current', 'location');
                if (heading.tagName === 'H3') anchorLink.classList.add('sdk-docs-toc-child');
                toc.append(anchorLink);
                this.sections.push({heading,link:anchorLink});
            }
            outline.append(toc);
            const references = element('div', 'sdk-docs-meta');
            references.append(
                element('h2', '', this.labels.reference),
                element('p', '', system.includes('RKNN') && !/^RKNN Model Zoo/.test(system)
                    ? `${system} v${this.version}` : system),
                link(source.startsWith('#') ? this.labels.tryExample : sourceName, source.replaceAll('{{sdk}}', this.version)),
                ...additionalSources.map(([label, url]) => link(label, url)),
            );
            const relatedLinks = element('div', 'sdk-docs-meta');
            relatedLinks.append(
                element('h2', '', this.labels.related),
                docsLink(this.title(articleById.get(related)), related, () => this.navigate(related)),
                link(platformLinks[api] ? t(...platformLinks[api]) : this.labels.openapi, api),
            );
            const metadata = element('div', 'sdk-docs-reference-links');
            metadata.append(references, relatedLinks);
            for (const entry of metadata.querySelectorAll('a')) {
                entry.append(icon(entry.target === '_blank' ? 'arrow-up-right' : 'arrow-right'));
            }
            this.reference.replaceChildren(...(headers.length ? [outline] : []), metadata);
            document.title = this.title(this.current) + ' · Mixtile AI Kit';
        }
    }

    window.initDocsCenter = () => {
        const host = document.getElementById('docs');
        if (!host) return;
        if (!center) center = new DocsCenter(host);
        center.showFromLocation();
    };
})();
