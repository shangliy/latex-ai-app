import React, { useState, useEffect, useRef } from 'react';
import { Upload, FileText, Sparkles, X, Settings, Play, Check, Download, Save, Eye, FileType, Undo } from 'lucide-react';

/**
 * UTILITIES
 */

// Helper to inject KaTeX scripts dynamically since we are in a single-file environment
const useKatex = () => {
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (document.getElementById('katex-css')) {
      setLoaded(true);
      return;
    }

    const link = document.createElement('link');
    link.id = 'katex-css';
    link.rel = 'stylesheet';
    link.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css';
    document.head.appendChild(link);

    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js';
    script.onload = () => {
      // Auto-render extension
      const autoRender = document.createElement('script');
      autoRender.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/contrib/auto-render.min.js';
      autoRender.onload = () => setLoaded(true);
      document.head.appendChild(autoRender);
    };
    document.head.appendChild(script);
  }, []);

  return loaded;
};

/**
 * COMPONENTS
 */

// Real OpenAI Integration
const callOpenAI = async (selectedText, prompt, apiKey) => {
  if (!apiKey) {
    // Fallback if no key is provided
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(`% [MOCK MODE - Enter API Key in Settings to use OpenAI]
% Simulated expansion based on: "${prompt}"

\\begin{itemize}
    \\item Expanded detail regarding: ${selectedText.substring(0, 20)}...
    \\item Additional mathematical context: $E = mc^2$
\\end{itemize}`);
      }, 1000);
    });
  }

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: "gpt-4o", // Or gpt-3.5-turbo if preferred
        messages: [
          {
            role: "system",
            content: "You are a helpful LaTeX writing assistant. The user will provide a snippet of LaTeX text and a request. You must output ONLY the replacement LaTeX code that fulfills the request. Do not wrap the output in markdown code blocks. Do not add conversational filler. If the user asks to explain something, write the explanation in LaTeX format (e.g., using % for comments or text inside the document)."
          },
          {
            role: "user",
            content: `Context (Original Text):\n"${selectedText}"\n\nRequest:\n${prompt}`
          }
        ],
        temperature: 0.7
      })
    });

    const data = await response.json();

    if (data.error) {
      throw new Error(data.error.message);
    }

    // Extract the content and strip any accidental markdown fences if the model adds them
    let content = data.choices[0].message.content;
    content = content.replace(/^```latex\n/, '').replace(/^```\n/, '').replace(/\n```$/, '');
    
    return content;

  } catch (error) {
    console.error("OpenAI API Error:", error);
    return `% ERROR calling OpenAI: ${error.message}\n% Please check your API key in settings.\n${selectedText}`;
  }
};

export default function AiLatexEditor() {
  const [content, setContent] = useState(`\\documentclass{article}
\\usepackage{fontspec}
\\usepackage{amsmath}

% XeLaTeX font settings are hidden in Web Preview 
% but work in PDF Preview
\\setmainfont{Times New Roman}

\\title{My XeLaTeX Paper}
\\author{Author Name}
\\date{\\today}

\\begin{document}

\\maketitle

\\section{Introduction}
Start selecting text here to test the AI features. 
Try selecting this equation:

$$f(x) = \\int_{-\\infty}^\\infty \\hat f(\\xi)\\,e^{2\\pi i \\xi x} \\,d\\xi$$

\\section{Multilingual Support}
Because the Web Preview ignores the specific font commands, 
it can easily display Unicode characters natively:
你好 (Hello), こんにちは (Hello), γεια σας (Hello).

\\section{Derivation}
Select this text and ask the AI to "explain this".
We can verify the results in the PDF preview tab.

\\end{document}`);

  const [selection, setSelection] = useState(null);
  const [isAiOpen, setIsAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [showFloatingBtn, setShowFloatingBtn] = useState(false);
  const [floatingPos, setFloatingPos] = useState({ x: 0, y: 0 });
  const [apiKey, setApiKey] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [highlightRange, setHighlightRange] = useState(null); // Track AI-added content
  const [prevContent, setPrevContent] = useState(null); // State for undoing the last AI action
  const [previewMode, setPreviewMode] = useState('web'); // 'web' or 'pdf'
  const [pdfUrl, setPdfUrl] = useState('');
  const [compiler, setCompiler] = useState('pdflatex'); // 'pdflatex' or 'xelatex'
  
  const textareaRef = useRef(null);
  const previewScrollRef = useRef(null); // Ref for the scrolling container in web mode
  const previewRef = useRef(null); // Ref for the content div
  const katexLoaded = useKatex();
  
  // Scrolling Sync Refs
  const isScrolling = useRef(null); // 'editor' | 'preview' | null
  const scrollTimeout = useRef(null);

  // --- RENDERING EFFECTS ---

  // 1. Web Preview Renderer
  useEffect(() => {
    if (previewMode === 'web' && katexLoaded && previewRef.current && window.renderMathInElement) {
      let renderContent = content;

      // Inject HTML highlighting markup if a range exists
      if (highlightRange) {
        const { start, end } = highlightRange;
        if (start >= 0 && end <= content.length) {
          renderContent = 
            content.slice(0, start) + 
            `<mark class="bg-yellow-200 cursor-pointer hover:bg-yellow-300 transition-colors rounded px-0.5" title="Click anywhere to remove highlight">` + 
            content.slice(start, end) + 
            `</mark>` + 
            content.slice(end);
        }
      }

      previewRef.current.innerHTML = formatContentForPreview(renderContent);
      
      // Trigger KaTeX
      window.renderMathInElement(previewRef.current, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true }
        ],
        throwOnError: false
      });
    }
  }, [content, katexLoaded, highlightRange, previewMode]);

  // 2. PDF Preview Generation
  useEffect(() => {
    if (previewMode === 'pdf') {
      const generatePdfUrl = () => {
        let pdfSource = content;

        // If we have a highlight, we need to inject the package and the colorbox
        if (highlightRange) {
          // 1. Ensure 'xcolor' or 'color' package is loaded in preamble
          if (!pdfSource.includes('\\usepackage{xcolor}') && !pdfSource.includes('\\usepackage{color}')) {
             pdfSource = pdfSource.replace('\\documentclass{article}', '\\documentclass{article}\n\\usepackage{xcolor}');
          }

          // 2. Wrap the specific range in \colorbox{yellow}{...}
          const { start, end } = highlightRange;
          const textToHighlight = content.slice(start, end);
          
          // Escape logic could go here, but strictly wrapping simple text:
          const highlightedText = `\\colorbox{yellow}{${textToHighlight}}`;
          
          pdfSource = 
            pdfSource.slice(0, start) + 
            highlightedText + 
            pdfSource.slice(end);
        }

        // Use latexonline.cc API with compiler option
        const encoded = encodeURIComponent(pdfSource);
        return `https://latexonline.cc/compile?text=${encoded}&force=true&command=${compiler}`;
      };

      setPdfUrl(generatePdfUrl());
    }
  }, [content, highlightRange, previewMode, compiler]);

  // Improved Web Formatter with XeLaTeX Compatibility cleaning
  const formatContentForPreview = (tex) => {
    let html = tex;
    
    // 1. Strip Comments
    html = html.replace(/(^|[^\\])%.*$/gm, '');

    // 2. Strip XeLaTeX/Preamble specifics that break HTML view
    // We remove these from the visual preview so the text content remains visible
    html = html
      .replace(/\\documentclass\{[^}]+\}/g, '')
      .replace(/\\usepackage(\[[^\]]*\])?\{[^}]+\}/g, '')
      .replace(/\\setmainfont(\[[^\]]*\])?\{[^}]+\}/g, '')
      .replace(/\\setsansfont(\[[^\]]*\])?\{[^}]+\}/g, '')
      .replace(/\\setmonofont(\[[^\]]*\])?\{[^}]+\}/g, '')
      .replace(/\\newfontfamily\\[a-zA-Z]+(\[[^\]]*\])?\{[^}]+\}/g, '')
      .replace(/\\xeCJKsetup\{[^}]+\}/g, '')
      .replace(/\\begin\{document\}/g, '')
      .replace(/\\end\{document\}/g, '');

    // 3. Structural Replacements
    html = html
      .replace(/\\title\{([^}]+)\}/g, '<h1 class="text-3xl font-bold text-center mb-4">$1</h1>')
      .replace(/\\author\{([^}]+)\}/g, '<div class="text-center text-slate-600 mb-2">$1</div>')
      .replace(/\\date\{([^}]+)\}/g, '<div class="text-center text-slate-500 mb-8">$1</div>')
      .replace(/\\maketitle/g, '<div class="border-b border-slate-100 mb-8"></div>')
      .replace(/\\section\{([^}]+)\}/g, '<h2 class="text-xl font-bold mt-6 mb-3 border-b pb-1">$1</h2>')
      .replace(/\\subsection\{([^}]+)\}/g, '<h3 class="text-lg font-semibold mt-4 mb-2">$1</h3>')
      
      // 4. Formatting
      .replace(/\\textbf\{([^}]+)\}/g, '<b>$1</b>')
      .replace(/\\textit\{([^}]+)\}/g, '<i>$1</i>')
      .replace(/\\underline\{([^}]+)\}/g, '<u>$1</u>')
      .replace(/\\emph\{([^}]+)\}/g, '<em>$1</em>')
      
      // 5. Lists
      .replace(/\\begin\{itemize\}/g, '<ul class="list-disc pl-5 space-y-1 my-2">')
      .replace(/\\end\{itemize\}/g, '</ul>')
      .replace(/\\begin\{enumerate\}/g, '<ol class="list-decimal pl-5 space-y-1 my-2">')
      .replace(/\\end\{enumerate\}/g, '</ol>')
      .replace(/\\item\s+(.+?)(\n|$)/g, '<li>$1</li>')
      
      // 6. Basic cleanup
      .replace(/\n\n/g, '<br/><br/>');

    return html;
  };

  const handleEditorChange = (e) => {
    setContent(e.target.value);
    // Clear highlight and undo history if user manually edits text
    if (highlightRange) setHighlightRange(null);
    if (prevContent) setPrevContent(null);
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setContent(event.target.result);
        setPrevContent(null);
        setHighlightRange(null);
      };
      reader.readAsText(file);
    }
  };

  const handleTextSelect = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    if (start !== end) {
      const selectedText = content.substring(start, end);
      setSelection({ start, end, text: selectedText });
    } else {
      setShowFloatingBtn(false);
      setSelection(null);
    }
  };

  const handleMouseUp = (e) => {
    const textarea = textareaRef.current;
    if (textarea && textarea.selectionStart !== textarea.selectionEnd) {
      // Show button near mouse
      const rect = textarea.getBoundingClientRect();
      let x = e.clientX;
      let y = e.clientY - 50; 
      
      setFloatingPos({ x, y });
      setShowFloatingBtn(true);
    } else {
      setShowFloatingBtn(false);
    }
  };

  const openAiDialog = () => {
    setShowFloatingBtn(false);
    setIsAiOpen(true);
  };

  const handleAiSubmit = async () => {
    if (!selection) return;

    setIsGenerating(true);
    
    // Call the OpenAI service
    const newText = await callOpenAI(selection.text, aiPrompt, apiKey);

    // Save current state for undo
    setPrevContent(content);

    // Splice the new text into the content
    const before = content.substring(0, selection.start);
    const after = content.substring(selection.end);
    const updatedContent = before + newText + after;

    setContent(updatedContent);
    
    // Set highlight range for the newly added text
    setHighlightRange({
      start: selection.start,
      end: selection.start + newText.length
    });

    setIsGenerating(false);
    setIsAiOpen(false);
    setAiPrompt('');
    setSelection(null);
  };

  const clearHighlight = () => setHighlightRange(null);
  
  const handleUndo = () => {
    if (prevContent) {
      setContent(prevContent);
      setPrevContent(null);
      setHighlightRange(null);
    }
  };

  // --- SYNC SCROLLING LOGIC ---
  const handleScroll = (source) => {
    // If scrolling is currently locked by the *other* side, ignore this event
    if (isScrolling.current && isScrolling.current !== source) return;

    isScrolling.current = source;

    // Elements
    const editorEl = textareaRef.current;
    const previewEl = previewScrollRef.current;

    if (editorEl && previewEl) {
      if (source === 'editor') {
        // Sync Editor -> Preview
        const percentage = editorEl.scrollTop / (editorEl.scrollHeight - editorEl.clientHeight);
        previewEl.scrollTop = percentage * (previewEl.scrollHeight - previewEl.clientHeight);
      } else {
        // Sync Preview -> Editor
        const percentage = previewEl.scrollTop / (previewEl.scrollHeight - previewEl.clientHeight);
        editorEl.scrollTop = percentage * (editorEl.scrollHeight - editorEl.clientHeight);
      }
    }

    // Release lock after a short delay
    if (scrollTimeout.current) clearTimeout(scrollTimeout.current);
    scrollTimeout.current = setTimeout(() => {
      isScrolling.current = null;
    }, 50);
  };

  return (
    <div className="flex flex-col h-screen bg-slate-50 font-sans text-slate-900">
      {/* Header */}
      <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6 shadow-sm z-10 shrink-0">
        <div className="flex items-center gap-2">
          <div className="bg-blue-600 p-2 rounded-lg">
            <FileText className="w-5 h-5 text-white" />
          </div>
          <h1 className="font-bold text-xl tracking-tight text-slate-800">LatexAI <span className="text-blue-600">Studio</span></h1>
        </div>

        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer transition-colors">
            <Upload className="w-4 h-4" />
            Upload .tex
            <input type="file" accept=".tex,.txt" className="hidden" onChange={handleFileUpload} />
          </label>
          
          <button 
            onClick={() => setShowSettings(!showSettings)}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-all"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Settings Panel */}
      {showSettings && (
        <div className="absolute top-16 right-6 w-80 bg-white border border-slate-200 shadow-xl rounded-lg p-4 z-20 animate-in fade-in slide-in-from-top-2">
          <div className="flex justify-between items-center mb-3">
            <h3 className="font-semibold text-sm">API Settings</h3>
            <button onClick={() => setShowSettings(false)}><X className="w-4 h-4 text-slate-400 hover:text-red-500" /></button>
          </div>
          <div className="space-y-2">
            <label className="text-xs text-slate-500">OpenAI API Key</label>
            <input 
              type="password" 
              placeholder="sk-..." 
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="w-full border border-slate-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-xs text-slate-400">Key is stored in browser memory only.</p>
          </div>
        </div>
      )}

      {/* Main Split View */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* Editor Pane (Left) */}
        <div className="w-1/2 flex flex-col border-r border-slate-200 bg-white relative">
          <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider flex justify-between items-center h-10 shrink-0">
            <span>Source Code</span>
            <div className="flex items-center gap-2">
               {selection && <span className="text-blue-600">Selection Active</span>}
               {prevContent && (
                 <button 
                   onClick={handleUndo} 
                   className="flex items-center gap-1 text-[10px] bg-red-50 text-red-600 px-2 py-0.5 rounded-full hover:bg-red-100 border border-red-100 transition-colors"
                   title="Undo the last AI modification"
                 >
                   <Undo className="w-3 h-3" />
                   Undo AI Change
                 </button>
               )}
               {highlightRange && (
                 <button onClick={clearHighlight} className="text-[10px] bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded-full hover:bg-yellow-200">
                   Clear Highlights
                 </button>
               )}
            </div>
          </div>
          <textarea
            ref={textareaRef}
            className="flex-1 w-full p-6 font-mono text-sm leading-relaxed outline-none resize-none text-slate-800 selection:bg-blue-100 selection:text-blue-900"
            value={content}
            onChange={handleEditorChange}
            onSelect={handleTextSelect}
            onMouseUp={handleMouseUp}
            onScroll={() => handleScroll('editor')}
            placeholder="Type your LaTeX here..."
            spellCheck="false"
          />
          
          {/* Floating AI Button */}
          {showFloatingBtn && (
            <div 
              className="fixed z-50 animate-in zoom-in duration-200"
              style={{ top: floatingPos.y, left: floatingPos.x }}
            >
              <button 
                onClick={openAiDialog}
                className="flex items-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-4 py-2 rounded-full shadow-lg hover:shadow-xl hover:scale-105 transition-all text-sm font-medium"
              >
                <Sparkles className="w-4 h-4" />
                Ask AI
              </button>
            </div>
          )}
        </div>

        {/* Preview Pane (Right) */}
        <div className="w-1/2 flex flex-col bg-slate-100">
           <div className="bg-white border-b border-slate-200 px-4 py-2 flex justify-between items-center h-10 shrink-0">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Preview</span>
              {previewMode === 'pdf' && (
                <select 
                  value={compiler}
                  onChange={(e) => setCompiler(e.target.value)}
                  className="text-xs border border-slate-200 rounded px-2 py-0.5 bg-slate-50 text-slate-600 focus:outline-none focus:border-blue-400"
                >
                  <option value="pdflatex">pdfLaTeX (Standard)</option>
                  <option value="xelatex">XeLaTeX (Modern)</option>
                </select>
              )}
            </div>
            
            <div className="flex bg-slate-100 p-0.5 rounded-lg">
              <button 
                onClick={() => setPreviewMode('web')}
                className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-all ${previewMode === 'web' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                <Eye className="w-3 h-3" />
                Web
              </button>
              <button 
                onClick={() => setPreviewMode('pdf')}
                className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-all ${previewMode === 'pdf' ? 'bg-white text-red-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                <FileType className="w-3 h-3" />
                PDF
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-hidden relative" onClick={() => previewMode === 'web' && clearHighlight()}>
            
            {/* WEB PREVIEW MODE */}
            {previewMode === 'web' && (
              <div 
                ref={previewScrollRef}
                className="h-full overflow-y-auto p-8"
                onScroll={() => handleScroll('preview')}
              >
                <div 
                  ref={previewRef}
                  className="prose prose-slate max-w-none bg-white p-12 shadow-md border border-slate-200 min-h-[800px] mx-auto w-[210mm]" // A4 Approx
                >
                  {!katexLoaded && <div className="text-slate-400 italic">Loading Renderer...</div>}
                </div>
              </div>
            )}

            {/* PDF PREVIEW MODE */}
            {previewMode === 'pdf' && (
              <div className="w-full h-full flex flex-col">
                {pdfUrl ? (
                  <iframe 
                    src={pdfUrl} 
                    className="w-full h-full border-none"
                    title="PDF Preview"
                  />
                ) : (
                  <div className="flex items-center justify-center h-full text-slate-400">
                    Generating PDF URL...
                  </div>
                )}
                {content.length > 2000 && (
                  <div className="absolute bottom-4 right-4 bg-yellow-50 text-yellow-700 text-xs px-3 py-2 rounded shadow-lg border border-yellow-200 max-w-xs">
                    ⚠️ Content is long. PDF generation might fail due to URL limits.
                  </div>
                )}
              </div>
            )}

          </div>
        </div>
      </div>

      {/* AI Interaction Modal */}
      {isAiOpen && (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="bg-gradient-to-r from-indigo-50 to-blue-50 p-6 border-b border-blue-100">
              <div className="flex justify-between items-start mb-2">
                <div className="flex items-center gap-2 text-blue-700">
                  <Sparkles className="w-5 h-5" />
                  <h2 className="font-semibold text-lg">AI Assistant</h2>
                </div>
                <button 
                  onClick={() => setIsAiOpen(false)} 
                  className="text-slate-400 hover:text-slate-600 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <div className="mt-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Selected Context</span>
                  <span className="text-xs text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-100">
                    {selection?.text.length} chars
                  </span>
                </div>
                <div className="bg-white rounded-md border border-slate-200 p-3 shadow-sm max-h-32 overflow-y-auto">
                  <pre className="font-mono text-sm text-slate-700 whitespace-pre-wrap">
                    {selection?.text}
                  </pre>
                </div>
              </div>
            </div>

            <div className="p-6">
              <label className="block text-sm font-medium text-slate-700 mb-2">Prompt</label>
              <div className="relative">
                <textarea
                  className="w-full border border-slate-300 rounded-lg p-3 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none min-h-[100px]"
                  placeholder="e.g., 'Expand this equation step-by-step' or 'Make this introduction more formal'"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="mt-6 flex justify-end gap-3">
                <button 
                  onClick={() => setIsAiOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleAiSubmit}
                  disabled={!aiPrompt.trim() || isGenerating}
                  className="flex items-center gap-2 px-6 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-lg shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isGenerating ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Generate & Replace
                    </>
                  )}
                </button>
              </div>
            </div>
            
            <div className="bg-slate-50 px-6 py-3 border-t border-slate-100 text-xs text-slate-400 text-center">
              Powered by OpenAI (Key must be set in settings)
            </div>
          </div>
        </div>
      )}
    </div>
  );
}