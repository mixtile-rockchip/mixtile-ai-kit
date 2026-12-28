(() => {
    'use strict';

    const {t} = window.sdkLocale;
    const {soc, pcie, kitVersion, apps} = document.documentElement.dataset;
    const supported = apps === undefined ? null : new Set(apps.split(' '));
    const groups = {
        start: ['快速上手', 'Getting started', 'layers'],
        interfaces: ['开发接入', 'Integration', 'code'],
        models: ['模型与转换', 'Models & conversion', 'cube'],
        foundations: ['工具与排查', 'Tools & diagnostics', 'chip'],
        vision: ['视觉应用', 'Vision', 'layers'],
        audio: ['音频应用', 'Audio', 'layers'],
        language: ['语言应用', 'Language', 'layers'],
    };
    const platformLinks = {
        '#device': ['设备监控', 'Device Monitor'], '#settings': ['设置', 'Settings'],
        '#models': ['模型库', 'Model Hub'], '#convert': ['模型转换', 'Model Converter'],
        '#api': ['API 调试', 'API Explorer'], '#sdk': ['SDK 快速上手', 'SDK Quick Start'],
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
    // Stable document IDs also keep links from earlier releases working.
    const articles = [
        ["deploy", "start", "安装与首次推理", "Installation and first inference", "Mixtile OS", "models", "#sdk"],
        ["hardware", "start", "各芯片支持的应用", "Applications by device", "RK3568 · RK3588 · RK1820", "bsp", "#device"],
        ["models", "start", "下载与切换模型", "Download and switch models", "Model Hub", "packages", "#models"],
        ["rk1820", "start", "RK1820 加速卡", "RK1820 accelerators", "RKNN3 · PCIe", "example-chat", "#device"],
        ["update", "start", "更新与数据目录", "Updates and storage", "Docker · systemd", "deploy", "#settings"],
        ["delivery", "interfaces", "在容器外使用 SDK", "Use the SDK outside Docker", "C / C++", "cpp-sdk", "#sdk"],
        ["cpp-sdk", "interfaces", "接入 C/C++ 工程", "C/C++ integration", "CMake · RKNN", "runtime", "#sdk"],
        ["adapter", "interfaces", "视频与摄像头分类", "Video and camera classification", "C++ · FFmpeg · RTSP", "delivery", "#sdk"],
        ["python-sdk", "interfaces", "Python 调用示例", "Python client examples", "Python 3 · HTTP", "rest", "#api"],
        ["rest", "interfaces", "HTTP 接口与鉴权", "HTTP endpoints and access", "REST · JSON", "services", "#api"],
        ["services", "interfaces", "加载与复用聊天会话", "Resident chat sessions", "HTTP · SSE", "example-chat", "#api"],
        ["packages", "models", "导入模型包", "Import a model package", "ZIP · RKLLM · ONNX", "models", "#models"],
        ["convert", "models", "ONNX 转 RKNN", "Convert ONNX to RKNN", "RK3568 · RK3588", "quantize", "#convert"],
        ["quantize", "models", "INT8 量化与验证", "INT8 calibration and validation", "RKNN Toolkit2", "convert", "#convert"],
        ["yolo26", "models", "选择目标检测模型", "Choose a detection model", "YOLO · YOLO26", "example-image-detection", "#models"],
        ["rkllm", "models", "接入本地语言模型", "Local language models", "RKLLM · RKNN3", "example-chat", "#models"],
        ["bsp", "foundations", "系统与驱动排查", "OS and driver checks", "Mixtile OS", "hardware", "#device"],
        ["toolkit", "foundations", "在电脑上使用 Toolkit2", "Toolkit2 on a workstation", "Python · ONNX", "convert", "#convert"],
        ["runtime", "foundations", "RKNN 输入与输出", "RKNN inputs and outputs", "RKNN · C API", "cpp-sdk", "#sdk"],
        ["video-benchmark", "foundations", "查看视频推理性能", "Measure video performance", "FPS · RTSP", "example-video", "#device"],
        ["example-image-detection", "vision", "图片目标检测", "Image object detection", "YOLO", "yolo26", "#examples/image-detection"],
        ["example-classification", "vision", "图像分类", "Image classification", "ResNet · MobileNet", "delivery", "#examples/classification"],
        ["example-video", "vision", "多路视频目标检测", "Multi-stream object detection", "MP4 · RTSP", "video-benchmark", "#examples/video"],
        ["example-depth", "vision", "单目深度估计", "Monocular depth estimation", "Depth Anything V2", "rest", "#examples/depth"],
        ["example-grounding", "vision", "开放词汇目标检测", "Open-vocabulary object detection", "Qwen · grounding", "example-vqa", "#examples/grounding"],
        ["example-pose", "vision", "多人姿态估计", "Multi-person pose estimation", "YOLO Pose · RTSP", "example-video", "#examples/pose"],
        ["example-segmentation", "vision", "实例分割", "Instance segmentation", "YOLO · masks", "example-image-detection", "#examples/segmentation"],
        ["example-ocr", "vision", "文字检测与识别", "Text detection and recognition", "OCR", "rest", "#examples/ocr"],
        ["example-oriented-detection", "vision", "旋转目标检测", "Oriented object detection", "YOLO · OBB", "example-image-detection", "#examples/oriented-detection"],
        ["example-vqa", "vision", "图片问答", "Image question answering", "SmolVLM · RK1820", "example-chat", "#examples/rk1820-vision"],
        ["example-asr", "audio", "流式语音转写", "Streaming speech transcription", "Zipformer · Qwen3-ASR", "example-recordings", "#examples/asr"],
        ["example-recordings", "audio", "多语种录音转写", "Multilingual recording transcription", "SenseVoice · Paraformer", "example-asr", "#examples/recordings"],
        ["example-tts", "audio", "语音合成", "Speech synthesis", "Piper · WAV", "rest", "#examples/tts"],
        ["example-chat", "language", "大模型对话", "LLM Chat", "Qwen · VL · tokens", "services", "#examples/chat"],
        ["example-translate", "language", "中英短句翻译", "English–Chinese translation", "Qwen · HY-MT", "rest", "#examples/translate"],
        ["example-embedding", "language", "智能搜索", "Smart search", "MiniLM · Qwen3-Embedding · GME", "example-rerank", "#examples/embedding"],
        ["example-rerank", "language", "文本重排", "Document reranking", "Qwen · reranker", "example-embedding", "#examples/rerank"],
        ["example-rk1820-intent", "language", "文本分类", "Text classification", "Laya · RK1820", "rk1820", "#examples/rk1820-intent"],
    ];
    window.sdkDocIndex = articles.map(([id, , title, english, keywords, , target]) =>
        ({title, english, target, keywords: [title, english, keywords].join(' '), href: '?doc=' + encodeURIComponent(id) + '#docs'}));
    const articleById = new Map(articles.map(article => [article[0], article]));
    const translations = {
        zh: {
            title: '开发文档', intro: '安装、模型下载、原生 SDK 与应用示例', language: '语言',
            navigation: '文档分类', search: '搜索标题或正文', noResults: '找不到匹配的文档。', toc: '本页目录',
            reference: '相关入口', related: '相关 API 与指南', openapi: 'OpenAPI 规范',
            loading: '正在加载文档…', failed: '无法加载文档。', retry: '重试', copy: '复制', copied: '已复制',
            copyError: '请选择并手动复制',
            previous:'上一篇', next:'下一篇', expand:'专注阅读', close:'退出专注',
            link:'复制链接', wrap:'自动换行', results:'条结果', tryExample:'打开示例', top:'返回顶部',
        },
        en: {
            title: 'Documentation', intro: 'Setup, model downloads, native SDK and application examples',
            language: 'Language', navigation: 'Browse docs', search: 'Search docs',
            noResults: 'No matching documents.', toc: 'On this page', reference: 'Open in the kit', related: 'Related APIs & guides',
            openapi: 'OpenAPI specification', loading: 'Loading documentation…',
            failed: 'Could not load the document.', retry: 'Retry', copy: 'Copy', copied: 'Copied',
            copyError: 'Select and copy the text manually',
            previous:'Previous', next:'Next', expand:'Focus mode', close:'Exit focus',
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

    function markdownFor(language, id) {
        const key = `${language}/${id}`;
        if (!cachedMarkdown.has(key)) {
            cachedMarkdown.set(key, fetch(`/assets/sdk-docs/${key}.md?v=${encodeURIComponent(kitVersion || 'local')}`).then(response => {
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
            this.closed = new Set(['vision', 'audio', 'language']);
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
            const target = [soc, pcie].filter(Boolean).join(' + ');
            settings.append(element('span', 'docs-context', [target, kitVersion && 'v' + kitVersion].filter(Boolean).join(' · ')));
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
            const [id, , , , system, related, target] = article;
            const example = target.startsWith('#examples/');
            const available = !example || !supported || supported.has(target.slice('#examples/'.length));
            const labels = this.labels;
            this.renderNavigation();
            this.article.replaceChildren(element('p', 'sdk-docs-empty', labels.loading));
            this.article.setAttribute('aria-busy', 'true');
            this.reference.replaceChildren();

            try {
                const [renderer, markdown] = await Promise.all([markdownRenderer(), markdownFor(this.language, id)]);
                if (renderId !== this.renderCount) return;
                this.article.innerHTML = renderer.render(markdown.replaceAll('http://127.0.0.1:8088', location.origin));
                for (const sourceLink of this.article.querySelectorAll('a[href]')) {
                    const doc = /^([a-z0-9-]+)\.md$/.exec(sourceLink.getAttribute('href'))?.[1];
                    if (articleById.has(doc)) {
                        sourceLink.replaceWith(docsLink(sourceLink.textContent, doc, () => this.navigate(doc)));
                    } else if (sourceLink.origin !== location.origin) {
                        sourceLink.target = '_blank';
                        sourceLink.rel = 'noopener noreferrer';
                    }
                }
                const category = groups[article[1]];
                const tools = element('div','docs-article-tools');
                const context = element('span','docs-context',t(...category));
                context.prepend(icon(category[2]));
                tools.append(context,copyButton(labels.link,labels,()=>docsUrl(id,this.visibleAnchor).href,'link'));
                this.article.prepend(tools);
                if (!available) {
                    const notice = element('p', 'sdk-docs-version-note', t(
                        '当前设备未提供这个应用。可阅读接入说明，或在模型库查看本机支持的模型。',
                        'This application is unavailable on this device. See Model Hub for compatible models.'));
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
                this.renderReference({ system, related, target, example, available, anchor });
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

        renderReference({ system, related, target, example, available, anchor: currentAnchor }) {
            const id = this.current[0];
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
                element('p', '', system),
                available ? link(example ? this.labels.tryExample : t(...platformLinks[target]), target)
                          : link(t(...platformLinks['#models']), '#models'),
            );
            const relatedLinks = element('div', 'sdk-docs-meta');
            relatedLinks.append(
                element('h2', '', this.labels.related),
                docsLink(this.title(articleById.get(related)), related, () => this.navigate(related)),
                link(this.labels.openapi, '/openapi.json'),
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
