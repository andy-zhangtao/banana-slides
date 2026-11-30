import { ReportForm, emptyReport, buildReportPrompt } from '@/components/shared/ReportForm';
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Sparkles, FileText, FileEdit, Paperclip, ChevronDown, Upload, RefreshCw, FilePlus, ArrowRight, X, Layers, FileStack } from 'lucide-react';
import { Button, useToast, MaterialGeneratorModal, MaterialCenterModal, MaterialSelector, ReferenceFileList, ReferenceFileSelector, FilePreviewModal, Footer } from '@/components/shared';
import { AppHeader } from '@/components/layout/AppHeader';
import { Button as UiButton } from '@/components/ui/button';
import { MarkdownTextarea, type MarkdownTextareaRef } from '@/components/shared/MarkdownTextarea';
import { getTemplateFile } from '@/components/shared/TemplateSelector';
import { listUserTemplates, type UserTemplate, uploadReferenceFile, type ReferenceFile, associateFileToProject, triggerFileParse, associateMaterialsToProject, createPptRenovationProject } from '@/api/endpoints';
import { useProjectStore } from '@/store/useProjectStore';
import { devLog } from '@/utils/logger';
import { useImagePaste, buildMaterialsMarkdown } from '@/hooks/useImagePaste';
import type { Material } from '@/types';
import { useT } from '@/hooks/useT';
import { ASPECT_RATIO_OPTIONS } from '@/config/aspectRatio';
import { isDesktop } from '@/utils';

type CreationType = 'idea' | 'document' | 'outline' | 'description' | 'ppt_renovation' | 'style_shell';

// 支持作为参考文件上传的文档扩展名（与后端 file_parser_service 保持一致）
const ALLOWED_DOC_EXTENSIONS = ['pdf', 'docx', 'pptx', 'doc', 'ppt', 'xlsx', 'xls', 'csv', 'txt', 'md'];

// 页面特有翻译 - AI 可以直接看到所有文案，保留原始 key 结构
const homeI18n = {
  zh: {
    nav: {
      materialGenerate: '素材生成', materialCenter: '素材中心',
      history: '历史项目', settings: '设置', help: '帮助'
    },
    settings: {
      language: { label: '界面语言' },
      theme: { label: '主题模式', light: '浅色', dark: '深色', system: '跟随系统' }
    },
    home: {
      title: '梦幻 PPT',
      subtitle: '把一句意图，铺成整场幻灯片',
      support: '选一条路径进入创作。不必先填完整大纲，后面随时改。',
      workspaceLabel: '创作台',
      advancedLabel: '进阶',
      shellBindTitle: '绑定视觉壳',
      shellNone: '暂不绑定',
      shellExtract: '去提取',
      features: {
        oneClick: '一句话生成 PPT',
        naturalEdit: '自然语言修改',
        regionEdit: '指定区域编辑',
        export: '一键导出 PPTX/PDF',
      },
      tabs: {
        idea: '从意图开始',
        document: '从材料开始',
        style_shell: '借一套视觉壳',
        outline: '粘贴大纲',
        description: '粘贴页描述',
        ppt_renovation: '重写旧稿',
      },
      tabDescriptions: {
        idea: '以主题意图生成结构化大纲与页面草案。',
        document: '基于已上传材料与主题意图生成演示文稿。',
        style_shell: '上传现有演示文稿，提取去字视觉底板，供后续内容套用。',
        outline: '直接导入既有大纲，进入后续编排。',
        description: '基于逐页描述进入生图准备。',
        ppt_renovation: '保留原稿结构与信息点，按新风格重新生成画面。',
      },
      placeholders: {
        idea: '例如：给管理层讲清楚 Q2 增长与下一阶段投入重点',
        document: '先用回形针挂上 PDF / Word / Markdown，再写一句这份材料要讲成什么。',
        outline:
          '按页粘贴大纲，例如：\n\n第一页：AI 的起源\n- 1956 年达特茅斯会议\n- 早期研究者的愿景\n\n第二页：机器学习的发展\n- 从规则驱动到数据驱动\n- 经典算法介绍\n\n第三页：未来展望\n- 趋势与挑战\n\n支持「标题 + 要点」，也可只写标题。',
        description:
          '按页粘贴描述，空行分页，例如：\n\n第一页：AI 的起源\n介绍人工智能概念的诞生，从 1956 年达特茅斯会议讲起。左文右图，左侧时间线，右侧复古计算机插画。\n\n第二页：机器学习的发展\n说明从规则驱动到数据驱动的转变。深蓝背景，中央算法对比图，底部关键里程碑。\n\n每页可写内容、版式与视觉要求。',
      },
      template: {
        title: '风格',
        useTextStyle: '使用文字描述风格',
        imageMode: '画面',
        textMode: '文字',
        multiMode: '每页独立模板',
        multiModeHint: '每页可使用不同模板，创建后在模板配置页逐页指定',
      },
      actions: {
        selectFile: '选择参考文件',
        parsing: '解析中...',
        createProject: '创建新项目',
        startBlank: '从空白页手动排',
        startBlankHint: '跳过 AI 大纲，自己加页或导入',
        freeInput: '自由写',
        reportBuilder: '汇报表单',
      },
      renovation: {
        uploadHint: '拖入或点选 PDF / PPTX',
        formatHint: '推荐 PDF，兼容更稳',
        keepLayout: '尽量保留原排版结构',
        onlyPdfPptx: '仅支持 PDF 和 PPTX 文件',
        uploadFile: '请先上传 PDF 或 PPTX 文件',
      },
      messages: {
        enterContent: '请输入内容',
        filesParsing: '还有 {{count}} 个参考文件正在解析中，请等待解析完成',
        projectCreateFailed: '项目创建失败',
        multiModeSwitchFailed: '切换到每页独立模板失败，请在项目内重试',
        uploadingImage: '正在上传图片并识别内容...',
        imageUploadSuccess: '图片上传成功！已插入到光标位置',
        imageUploadFailed: '图片上传失败',
        fileUploadSuccess: '文件上传成功',
        fileUploadFailed: '文件上传失败',
        fileTooLarge: '文件过大：{{size}}MB，最大支持 200MB',
        fileUploadInProgress: '正在上传文件，请等待当前上传完成后再试',
        unsupportedFileType: '不支持的文件类型: {{type}}',
        loadTemplateFailed: '加载模板失败，请重新选择或上传模板',
        pptTip: '建议先在本地将 PPTX 转为 PDF 后再上传，可获得更好的兼容性和更快的处理速度',
        filesAdded: '已添加 {{count}} 个参考文件',
        imageRemoved: '已移除图片',
        serviceTestTip: '建议先到设置页底部进行服务测试，避免后续功能异常',
        verifying: '正在验证 API 配置...',
        verifyFailed: '请在设置页配置正确的 API Key，并在页面底部点击「服务测试」验证',
      },
    },
  },
  en: {
    nav: {
      materialGenerate: 'Generate Material', materialCenter: 'Material Center',
      history: 'History', settings: 'Settings', help: 'Help'
    },
    settings: {
      language: { label: 'Interface Language' },
      theme: { label: 'Theme', light: 'Light', dark: 'Dark', system: 'System' }
    },
    home: {
      title: 'DreamPPT',
      subtitle: 'Turn one intent into a full deck',
      support: 'Pick a path and start. You do not need a finished outline first.',
      workspaceLabel: 'Workspace',
      advancedLabel: 'Advanced',
      shellBindTitle: 'Bind a visual shell',
      shellNone: 'None',
      shellExtract: 'Extract',
      features: {
        oneClick: 'One-click PPT generation',
        naturalEdit: 'Natural language editing',
        regionEdit: 'Region-specific editing',
        export: 'Export to PPTX/PDF',
      },
      tabs: {
        idea: 'From intent',
        document: 'From sources',
        style_shell: 'Borrow a shell',
        outline: 'Paste outline',
        description: 'Paste page notes',
        ppt_renovation: 'Rewrite a deck',
      },
      tabDescriptions: {
        idea: 'Generate a structured outline and page draft from a topic intent.',
        document: 'Build a deck from uploaded materials and a topic intent.',
        style_shell: 'Upload an existing deck and extract a text-free visual plate for later use.',
        outline: 'Import an existing outline and continue editing.',
        description: 'Proceed to image prep from per-page descriptions.',
        ppt_renovation: 'Keep structure and facts; regenerate visuals in a new style.',
      },
      placeholders: {
        idea: 'e.g. Brief leadership on Q2 growth and next-quarter bets',
        document: 'Attach PDF / Word / Markdown with the paperclip, then write what the deck should cover.',
        outline:
          'Paste an outline by slide, e.g.\n\nSlide 1: Origins of AI\n- 1956 Dartmouth Conference\n- Early researchers’ vision\n\nSlide 2: Rise of machine learning\n- From rules to data\n- Classic algorithms\n\nSlide 3: Outlook\n- Trends and challenges\n\nTitles with bullets, or titles only.',
        description:
          'Paste per-slide notes, blank line between slides, e.g.\n\nSlide 1: Origins of AI\nIntroduce AI’s birth from the 1956 Dartmouth Conference. Left text, right image; timeline on the left, retro computer art on the right.\n\nSlide 2: Rise of machine learning\nExplain the shift from rules to data. Dark blue field, comparison chart center, milestones at the bottom.\n\nInclude content, layout, and visual notes per slide.',
      },
      template: {
        title: 'Style',
        useTextStyle: 'Use text description for style',
        imageMode: 'Image',
        textMode: 'Text',
        multiMode: 'Per-page templates',
        multiModeHint: 'Each page can use a different template; assign them per page on the setup page after creation',
      },
      actions: {
        selectFile: 'Select reference file',
        parsing: 'Parsing...',
        createProject: 'Create New Project',
        startBlank: 'Start from blank pages',
        startBlankHint: 'Skip AI outline — add or import pages yourself',
        freeInput: 'Free write',
        reportBuilder: 'Report form',
      },
      renovation: {
        uploadHint: 'Drop or choose a PDF / PPTX',
        formatHint: 'PDF recommended for reliability',
        keepLayout: 'Prefer keeping the original layout',
        onlyPdfPptx: 'Only PDF and PPTX files are supported',
        uploadFile: 'Please upload a PDF or PPTX file first',
      },
      messages: {
        enterContent: 'Please enter content',
        filesParsing: '{{count}} reference file(s) are still parsing, please wait',
        projectCreateFailed: 'Failed to create project',
        multiModeSwitchFailed: 'Failed to switch to per-page templates; please retry inside the project',
        uploadingImage: 'Uploading and recognizing image...',
        imageUploadSuccess: 'Image uploaded! Inserted at cursor position',
        imageUploadFailed: 'Failed to upload image',
        fileUploadSuccess: 'File uploaded successfully',
        fileUploadFailed: 'Failed to upload file',
        fileTooLarge: 'File too large: {{size}}MB, maximum 200MB',
        fileUploadInProgress: 'A file upload is already in progress — please wait for it to finish',
        unsupportedFileType: 'Unsupported file type: {{type}}',
        loadTemplateFailed: 'Failed to load the template. Please select or upload it again',
        pptTip: 'We recommend converting your PPTX to PDF locally before uploading for better compatibility and faster processing',
        filesAdded: 'Added {{count}} reference file(s)',
        imageRemoved: 'Image removed',
        serviceTestTip: 'Test services in Settings first to avoid issues',
        verifying: 'Verifying API configuration...',
        verifyFailed: 'Please configure a valid API Key in Settings and click "Service Test" at the bottom to verify',
      },
    },
  },
};

export const Home: React.FC = () => {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const t = useT(homeI18n);
  const { initializeProject, isGlobalLoading, switchTemplateMode } = useProjectStore();
  const { show, ToastContainer } = useToast();

  const [activeTab, setActiveTab] = useState<CreationType>('idea');
  const [styleShellSetId, setStyleShellSetId] = useState<string>('');
  const [multiTemplateMode, setMultiTemplateMode] = useState(false);
  const [freeContent, setFreeContent] = useState('');
  const [reportMode, setReportMode] = useState(false);
  const [reportFields, setReportFields] = useState({ ...emptyReport });
  const [reportPrompt, setReportPrompt] = useState('');
  const [reportEdited, setReportEdited] = useState(false);
  const structured = activeTab === 'idea' && reportMode;
  const content = structured ? reportPrompt : freeContent;
  const setContent = (value: React.SetStateAction<string>) => {
    if (structured) { setReportPrompt(value); setReportEdited(true); }
    else setFreeContent(value);
  };
  const [selectedTemplate, setSelectedTemplate] = useState<File | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [selectedPresetTemplateId, setSelectedPresetTemplateId] = useState<string | null>(null);
  const [isMaterialModalOpen, setIsMaterialModalOpen] = useState(false);
  const [isMaterialCenterOpen, setIsMaterialCenterOpen] = useState(false);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [userTemplates, setUserTemplates] = useState<UserTemplate[]>([]);
  const [referenceFiles, setReferenceFiles] = useState<ReferenceFile[]>([]);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [isFileSelectorOpen, setIsFileSelectorOpen] = useState(false);
  const [previewFileId, setPreviewFileId] = useState<string | null>(null);

  const [useTemplateStyle, setUseTemplateStyle] = useState(false);
  const [templateStyle, setTemplateStyle] = useState('');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [isAspectRatioOpen, setIsAspectRatioOpen] = useState(false);
  const [renovationFile, setRenovationFile] = useState<File | null>(null);
  const [keepLayout, setKeepLayout] = useState(false);
  const renovationFileInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 持久化草稿到 sessionStorage，确保跳转设置页后返回时内容不丢失
  useEffect(() => {
    if (content) {
      sessionStorage.setItem('home-draft-content', content);
    }
  }, [content]);

  useEffect(() => {
    sessionStorage.setItem('home-draft-tab', activeTab);
  }, [activeTab]);


  // 检查是否有当前项目 & 加载用户模板
  useEffect(() => {
    const projectId = localStorage.getItem('currentProjectId');
    setCurrentProjectId(projectId);

    // 加载用户模板列表（用于按需获取File）
    const loadTemplates = async () => {
      try {
        const response = await listUserTemplates();
        if (response.data?.templates) {
          setUserTemplates(response.data.templates);
        }
      } catch (error) {
        console.error('加载用户模板失败:', error);
      }
    };
    loadTemplates();
  }, []);

  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const fromQuery = searchParams.get('style_shell_set_id');
    if (fromQuery) setStyleShellSetId(fromQuery);
  }, [searchParams]);

  useEffect(() => {
    const action = searchParams.get('action');
    if (action === 'material-generate') {
      setIsMaterialModalOpen(true);
      const nextSearchParams = new URLSearchParams(searchParams);
      nextSearchParams.delete('action');
      setSearchParams(nextSearchParams, { replace: true });
    } else if (action === 'material-center') {
      setIsMaterialCenterOpen(true);
      const nextSearchParams = new URLSearchParams(searchParams);
      nextSearchParams.delete('action');
      setSearchParams(nextSearchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleOpenMaterialModal = () => {
    // 在主页始终生成全局素材，不关联任何项目
    setIsMaterialModalOpen(true);
  };

  const textareaRef = useRef<MarkdownTextareaRef>(null);
  const [isMaterialSelectorOpen, setIsMaterialSelectorOpen] = useState(false);

  // Callback to insert at cursor position in the textarea
  const insertAtCursor = useCallback((markdown: string) => {
    textareaRef.current?.insertAtCursor(markdown);
  }, []);

  // 图片粘贴使用统一 hook（批量支持，不对非图片文件发出警告，由下方 handlePaste 处理文档）
  const { handlePaste: handleImagePaste, handleFiles: handleImageFiles, isUploading: isUploadingImage } = useImagePaste({
    projectId: null,
    setContent,
    showToast: show,
    warnUnsupportedTypes: false,
    insertAtCursor,
  });

  const handleMaterialSelect = useCallback((materials: Material[]) => {
    const markdown = buildMaterialsMarkdown(materials, setContent);
    textareaRef.current?.insertAtCursor(markdown + '\n');
  }, [setContent]);

  // 检测粘贴事件，图片走 hook，文档走独立逻辑
  const handlePaste = async (e: React.ClipboardEvent<HTMLElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    // 分类：图片 vs 文档 vs 不支持
    let hasImages = false;
    const docFiles: File[] = [];
    const unsupportedExts: string[] = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind !== 'file') continue;
      const file = item.getAsFile();
      if (!file) continue;

      if (file.type.startsWith('image/')) {
        hasImages = true;
      } else {
        const fileExt = file.name.split('.').pop()?.toLowerCase();
        if (fileExt && ALLOWED_DOC_EXTENSIONS.includes(fileExt)) {
          docFiles.push(file);
        } else {
          unsupportedExts.push(fileExt || file.type);
        }
      }
    }

    // 图片交给 hook 处理（批量上传）
    if (hasImages) {
      handleImagePaste(e);
    }

    // 文档文件逐个上传
    if (docFiles.length > 0) {
      if (!hasImages) e.preventDefault();
      for (const file of docFiles) {
        await handleFileUpload(file);
      }
    }

    // 不支持的文件类型提示
    if (unsupportedExts.length > 0 && !hasImages && docFiles.length === 0) {
      show({ message: t('home.messages.unsupportedFileType', { type: unsupportedExts.join(', ') }), type: 'info' });
    }
  };

  // 上传文件
  // 在 Home 页面，文件始终上传为全局文件（不关联项目），因为此时还没有项目
  const handleFileUpload = useCallback(async (file: File) => {
    if (isUploadingFile) return;

    // 检查文件大小（前端预检查）
    const maxSize = 200 * 1024 * 1024; // 200MB
    if (file.size > maxSize) {
      show({ 
        message: t('home.messages.fileTooLarge', { size: (file.size / 1024 / 1024).toFixed(1) }), 
        type: 'error' 
      });
      return;
    }

    // 检查是否是PPT文件，提示建议使用PDF
    const fileExt = file.name.split('.').pop()?.toLowerCase();
    if (fileExt === 'ppt' || fileExt === 'pptx') 
      show({ message: t('home.messages.pptTip'), type: 'info' });
    
    setIsUploadingFile(true);
    try {
      // 在 Home 页面，始终上传为全局文件
      const response = await uploadReferenceFile(file, null);
      if (response?.data?.file) {
        const uploadedFile = response.data.file;
        setReferenceFiles(prev => [...prev, uploadedFile]);
        show({ message: t('home.messages.fileUploadSuccess'), type: 'success' });
        
        // 如果文件状态为 pending，自动触发解析
        if (uploadedFile.parse_status === 'pending') {
          try {
            const parseResponse = await triggerFileParse(uploadedFile.id);
            // 使用解析接口返回的文件对象更新状态
            if (parseResponse?.data?.file) {
              const parsedFile = parseResponse.data.file;
              setReferenceFiles(prev => 
                prev.map(f => f.id === uploadedFile.id ? parsedFile : f)
              );
            } else {
              // 如果没有返回文件对象，手动更新状态为 parsing（异步线程会稍后更新）
              setReferenceFiles(prev => 
                prev.map(f => f.id === uploadedFile.id ? { ...f, parse_status: 'parsing' as const } : f)
              );
            }
          } catch (parseError: any) {
            console.error('触发文件解析失败:', parseError);
            // 解析触发失败不影响上传成功提示
          }
        }
      } else {
        show({ message: t('home.messages.fileUploadFailed'), type: 'error' });
      }
    } catch (error: any) {
      console.error('文件上传失败:', error);
      
      // 特殊处理413错误
      if (error?.response?.status === 413) {
        show({
          message: t('home.messages.fileTooLarge', { size: (file.size / 1024 / 1024).toFixed(1) }),
          type: 'error'
        });
      } else {
        show({
          message: `${t('home.messages.fileUploadFailed')}: ${error?.response?.data?.error?.message || error.message || ''}`.replace(/: $/, ''),
          type: 'error'
        });
      }
    } finally {
      setIsUploadingFile(false);
    }
  }, [isUploadingFile, show, t]);

  // 拖拽进来的文档文件：按扩展名过滤后复用 handleFileUpload（逐个上传+自动触发解析）
  const handleDocumentFiles = useCallback(async (files: File[]) => {
    // 已有上传在进行时告知用户，避免文件被静默丢弃（handleFileUpload 的 isUploadingFile 守卫）
    if (isUploadingFile) {
      show({ message: t('home.messages.fileUploadInProgress'), type: 'info' });
      return;
    }

    const accepted: File[] = [];
    const rejected: string[] = [];
    for (const file of files) {
      const ext = file.name.split('.').pop()?.toLowerCase();
      if (ext && ALLOWED_DOC_EXTENSIONS.includes(ext)) {
        accepted.push(file);
      } else {
        rejected.push(ext || file.type || file.name);
      }
    }

    if (rejected.length > 0) {
      // 去重扩展名，避免一次拖入多个同类型不支持文件时 toast 重复冗长
      show({
        message: t('home.messages.unsupportedFileType', {
          type: Array.from(new Set(rejected)).join(', '),
        }),
        type: 'info',
      });
    }

    for (const file of accepted) {
      await handleFileUpload(file);
    }
  }, [isUploadingFile, handleFileUpload, show, t]);

  // 从当前项目移除文件引用（不删除文件本身）
  const handleFileRemove = (fileId: string) => {
    setReferenceFiles(prev => prev.filter(f => f.id !== fileId));
  };

  // 文件状态变化回调
  const handleFileStatusChange = (updatedFile: ReferenceFile) => {
    setReferenceFiles(prev => 
      prev.map(f => f.id === updatedFile.id ? updatedFile : f)
    );
  };

  // 点击回形针按钮 - 打开文件选择器
  const handlePaperclipClick = () => {
    setIsFileSelectorOpen(true);
  };

  // 从选择器选择文件后的回调
  const handleFilesSelected = (selectedFiles: ReferenceFile[]) => {
    // 合并新选择的文件到列表（去重）
    setReferenceFiles(prev => {
      const existingIds = new Set(prev.map(f => f.id));
      const newFiles = selectedFiles.filter(f => !existingIds.has(f.id));
      // 合并时，如果文件已存在，更新其状态（可能解析状态已改变）
      const updated = prev.map(f => {
        const updatedFile = selectedFiles.find(sf => sf.id === f.id);
        return updatedFile || f;
      });
      return [...updated, ...newFiles];
    });
    show({ message: t('home.messages.filesAdded', { count: selectedFiles.length }), type: 'success' });
  };

  // 获取当前已选择的文件ID列表，传递给选择器（使用 useMemo 避免每次渲染都重新计算）
  const selectedFileIds = useMemo(() => {
    return referenceFiles.map(f => f.id);
  }, [referenceFiles]);

  // 文件选择变化
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    for (let i = 0; i < files.length; i++) {
      await handleFileUpload(files[i]);
    }

    // 清空 input，允许重复选择同一文件
    e.target.value = '';
  };

  const primaryTabs: CreationType[] = ['idea', 'document', 'style_shell', 'ppt_renovation'];
  const advancedTabs: CreationType[] = ['outline', 'description'];

  const tabConfig = {
    idea: {
      icon: <Sparkles size={18} />,
      label: t('home.tabs.idea'),
      placeholder: t('home.placeholders.idea'),
      description: t('home.tabDescriptions.idea'),
    },
    document: {
      icon: <FileStack size={18} />,
      label: t('home.tabs.document'),
      placeholder: t('home.placeholders.document'),
      description: t('home.tabDescriptions.document'),
    },
    style_shell: {
      icon: <Layers size={18} />,
      label: t('home.tabs.style_shell'),
      placeholder: '',
      description: t('home.tabDescriptions.style_shell'),
    },
    outline: {
      icon: <FileText size={18} />,
      label: t('home.tabs.outline'),
      placeholder: t('home.placeholders.outline'),
      description: t('home.tabDescriptions.outline'),
    },
    description: {
      icon: <FileEdit size={18} />,
      label: t('home.tabs.description'),
      placeholder: t('home.placeholders.description'),
      description: t('home.tabDescriptions.description'),
    },
    ppt_renovation: {
      icon: <RefreshCw size={18} />,
      label: t('home.tabs.ppt_renovation'),
      placeholder: '',
      description: t('home.tabDescriptions.ppt_renovation'),
    },
  };

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (structured && !reportFields.topic.trim()) {
      show({ message: i18n.language?.startsWith('zh') ? '请填写主题后继续' : 'Enter a topic to continue', type: 'error' });
      return;
    }
    if (activeTab === 'style_shell') {
      navigate('/style-shells');
      return;
    }

    // For ppt_renovation, validate file instead of content
    if (activeTab === 'ppt_renovation') {
      if (!renovationFile) {
        show({ message: t('home.renovation.uploadFile'), type: 'error' });
        return;
      }
    } else if (activeTab === 'document' && referenceFiles.length === 0) {
      show({
        message: i18n.language?.startsWith('zh')
          ? '请先上传至少一个参考文档'
          : 'Upload at least one reference document first',
        type: 'error',
      });
      return;
    } else if (!content.trim()) {
      show({ message: t('home.messages.enterContent'), type: 'error' });
      return;
    }

    // 检查是否有正在解析的文件
    const parsingFiles = referenceFiles.filter(f =>
      f.parse_status === 'pending' || f.parse_status === 'parsing'
    );
    if (parsingFiles.length > 0) {
      show({
        message: t('home.messages.filesParsing', { count: parsingFiles.length }),
        type: 'info'
      });
      return;
    }

    setIsSubmitting(true);
    try {
      // PPT 翻新模式：走独立的上传+异步解析流程
      if (activeTab === 'ppt_renovation' && renovationFile) {
        const styleDesc = templateStyle.trim() ? templateStyle.trim() : undefined;
        const result = await createPptRenovationProject(renovationFile, {
          keepLayout,
          templateStyle: styleDesc,
        });

        const projectId = result.data?.project_id;
        const taskId = result.data?.task_id;
        if (!projectId) {
          show({ message: t('home.messages.projectCreateFailed'), type: 'error' });
          return;
        }

        // Save project ID and task ID for DetailEditor to poll
        localStorage.setItem('currentProjectId', projectId);
        if (taskId) {
          localStorage.setItem('renovationTaskId', taskId);
        }

        // Clear draft
        sessionStorage.removeItem('home-draft-content');
        sessionStorage.removeItem('home-draft-tab');

        // Navigate to detail editor (will poll for task completion with skeleton UI)
        navigate(`/project/${projectId}/detail`);
        return;
      }

      // 如果有模板ID但没有File，按需加载
      let templateFile = selectedTemplate;
      if (!templateFile && (selectedTemplateId || selectedPresetTemplateId)) {
        const templateId = selectedTemplateId || selectedPresetTemplateId;
        if (templateId) {
          templateFile = await getTemplateFile(templateId, userTemplates);
          if (!templateFile) {
            show({ message: t('home.messages.loadTemplateFailed'), type: 'error' });
            return;
          }
        }
      }
      
      // 传递风格描述（只要有内容就传递，不管开关状态）
      const styleDesc = templateStyle.trim() ? templateStyle.trim() : undefined;

      // 传递参考文件ID列表，确保 AI 生成时能读取参考文件内容
      const refFileIds = referenceFiles
        .filter(f => f.parse_status === 'completed')
        .map(f => f.id);

      const creationType =
        activeTab === 'document'
          ? 'idea'
          : (activeTab as 'idea' | 'outline' | 'description');

      await initializeProject(
        creationType,
        content,
        templateFile || undefined,
        styleDesc,
        refFileIds.length > 0 ? refFileIds : undefined,
        aspectRatio,
        styleShellSetId
          ? { styleShellSetId, styleShellMode: multiTemplateMode ? 'multi' : 'single' }
          : undefined,
      );
      
      // 根据类型跳转到不同页面
      const projectId = localStorage.getItem('currentProjectId');
      if (!projectId) {
        show({ message: t('home.messages.projectCreateFailed'), type: 'error' });
        return;
      }

      // 每页独立模板：项目默认 single，创建后切到 multi（页级模板在模板配置页指定）
      if (multiTemplateMode) {
        try {
          await switchTemplateMode(projectId, { mode: 'multi' });
        } catch (error) {
          console.error('Failed to switch to multi-template mode:', error);
          show({ message: t('home.messages.multiModeSwitchFailed'), type: 'error' });
        }
      }

      // 关联未完成解析的参考文件（已完成的在 initializeProject 中关联）
      if (referenceFiles.length > 0) {
        const unassociatedFiles = referenceFiles.filter(f => f.parse_status !== 'completed');
        if (unassociatedFiles.length > 0) {
          devLog(`Associating ${unassociatedFiles.length} remaining reference files to project ${projectId}:`, unassociatedFiles);
          try {
            await Promise.all(
              unassociatedFiles.map(async file => {
                const response = await associateFileToProject(file.id, projectId);
                return response;
              })
            );
          } catch (error) {
            console.error('Failed to associate reference files:', error);
          }
        }
      }
      
      // 关联图片素材到项目（解析content中的markdown图片链接）
      const imageRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
      const materialUrls: string[] = [];
      let match;
      while ((match = imageRegex.exec(content)) !== null) {
        materialUrls.push(match[2]); // match[2] 是 URL
      }
      
      if (materialUrls.length > 0) {
        devLog(`Associating ${materialUrls.length} materials to project ${projectId}:`, materialUrls);
        try {
          const response = await associateMaterialsToProject(projectId, materialUrls);
          devLog('Materials associated successfully:', response);
        } catch (error) {
          console.error('Failed to associate materials:', error);
          // 不影响主流程，继续执行
        }
      } else {
        devLog('No materials to associate');
      }
      
      navigate(`/project/${projectId}/outline`);
    } catch (error: any) {
      console.error('创建项目失败:', error);
      const msg = error?.response?.data?.error?.message || error?.message || t('home.messages.projectCreateFailed');
      show({ message: msg, type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // 创建空白项目：不生成大纲，直接进入大纲页手动添加/导入页面
  const handleCreateBlank = async () => {
    setIsSubmitting(true);
    try {
      const styleDesc = templateStyle.trim() ? templateStyle.trim() : undefined;
      await initializeProject('blank', '', selectedTemplate || undefined, styleDesc, undefined, aspectRatio);

      const projectId = localStorage.getItem('currentProjectId');
      if (!projectId) {
        show({ message: t('home.messages.projectCreateFailed'), type: 'error' });
        return;
      }

      if (multiTemplateMode) {
        try {
          await switchTemplateMode(projectId, { mode: 'multi' });
        } catch (error) {
          console.error('Failed to switch to multi-template mode:', error);
          show({ message: t('home.messages.multiModeSwitchFailed'), type: 'error' });
        }
      }

      navigate(`/project/${projectId}/outline`);
    } catch (error: any) {
      console.error('创建空白项目失败:', error);
      const msg = error?.response?.data?.error?.message || error?.message || t('home.messages.projectCreateFailed');
      show({ message: msg, type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="dream-home relative min-h-screen overflow-hidden">
      {!isDesktop && <AppHeader />}

      <main className="relative mx-auto max-w-6xl px-4 py-8 md:px-6 md:py-12 lg:py-16">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.28fr)] lg:gap-14">
          {/* Left rail: brand + paths */}
          <aside className="lg:sticky lg:top-8 lg:self-start">
            <p className="text-[11px] font-medium uppercase tracking-[0.28em] text-muted-foreground">
              DreamPPT
            </p>
            <h1 className="mt-4 font-heading text-[clamp(2.4rem,5.5vw,3.75rem)] font-semibold leading-[1.05] tracking-tight text-foreground">
              {t('home.title')}
            </h1>
            <p className="mt-5 max-w-md text-lg leading-snug text-foreground/80 md:text-xl">
              {t('home.subtitle')}
            </p>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
              {t('home.support')}
            </p>

            <nav className="mt-10 space-y-1" aria-label={t('home.workspaceLabel')}>
              {primaryTabs.map((type, index) => {
                const active = activeTab === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setActiveTab(type)}
                    className={`group flex w-full items-start gap-3 rounded-none border-l-2 px-3 py-3 text-left transition-colors ${
                      active
                        ? 'border-l-banana bg-foreground/[0.04] text-foreground'
                        : 'border-l-transparent text-muted-foreground hover:border-l-border hover:bg-foreground/[0.03] hover:text-foreground'
                    }`}
                  >
                    <span className={`mt-0.5 font-mono text-[11px] tracking-wider ${active ? 'text-banana' : 'text-muted-foreground/70'}`}>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium md:text-[15px]">
                      <span className={active ? 'text-banana' : 'opacity-60'}>{tabConfig[type].icon}</span>
                      {tabConfig[type].label}
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="mt-8 border-t border-border/70 pt-5">
              <p className="mb-2 px-3 text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
                {t('home.advancedLabel')}
              </p>
              <nav className="space-y-1" aria-label={t('home.advancedLabel')}>
                {advancedTabs.map((type, index) => {
                  const active = activeTab === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setActiveTab(type)}
                      className={`group flex w-full items-center gap-3 rounded-none border-l-2 px-3 py-3 text-left transition-colors ${
                        active
                          ? 'border-l-banana bg-foreground/[0.04] text-foreground'
                          : 'border-l-transparent text-muted-foreground hover:border-l-border hover:bg-foreground/[0.03] hover:text-foreground'
                      }`}
                    >
                      <span className={`font-mono text-[11px] tracking-wider ${active ? 'text-banana' : 'text-muted-foreground/70'}`}>
                        {String(primaryTabs.length + index + 1).padStart(2, '0')}
                      </span>
                      <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium md:text-[15px]">
                        <span className={active ? 'text-banana' : 'opacity-60'}>{tabConfig[type].icon}</span>
                        {tabConfig[type].label}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </aside>

          {/* Right: workspace */}
          <section className="dream-workspace min-w-0 border border-border/80 bg-card/50 p-5 backdrop-blur-sm md:p-7">
            <div className="mb-5 border-b border-border/60 pb-4">
              <p className="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
                {t('home.workspaceLabel')}
              </p>
              <h2 className="mt-1 font-heading text-xl font-semibold tracking-tight text-foreground md:text-2xl">
                {tabConfig[activeTab].label}
              </h2>
            </div>

            {activeTab === 'style_shell' ? (
              <div className="space-y-5">
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {t('home.tabDescriptions.style_shell')}
                </p>
                <UiButton size="lg" onClick={() => navigate('/style-shells')} className="gap-2">
                  <Layers />
                  {t('home.shellExtract')}
                  <ArrowRight className="opacity-70" />
                </UiButton>
              </div>
            ) : null}

            {activeTab !== 'style_shell' && (
              <div className="space-y-5">
                {activeTab === 'ppt_renovation' ? (
                  <div className="space-y-4">
                    <div
                      className="cursor-pointer border border-dashed border-border bg-background/40 px-6 py-10 text-center transition-colors hover:border-banana/60 hover:bg-background/70"
                      onClick={() => renovationFileInputRef.current?.click()}
                      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const file = e.dataTransfer.files[0];
                        if (file && (file.name.toLowerCase().endsWith('.pdf') || file.name.toLowerCase().endsWith('.pptx') || file.name.toLowerCase().endsWith('.ppt'))) {
                          setRenovationFile(file);
                          const ext = file.name.split('.').pop()?.toLowerCase();
                          if (ext === 'ppt' || ext === 'pptx') {
                            show({ message: t('home.messages.pptTip'), type: 'info' });
                          }
                        } else {
                          show({ message: t('home.renovation.onlyPdfPptx'), type: 'error' });
                        }
                      }}
                    >
                      {renovationFile ? (
                        <div className="flex items-center justify-center gap-3">
                          <FileText size={22} className="text-banana" />
                          <div className="text-left">
                            <p className="text-sm font-medium text-foreground">{renovationFile.name}</p>
                            <p className="text-xs text-muted-foreground">{(renovationFile.size / 1024 / 1024).toFixed(1)} MB</p>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setRenovationFile(null); }}
                            className="ml-2 text-muted-foreground transition-colors hover:text-destructive"
                          >
                            <X size={16} />
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <Upload size={28} className="mx-auto text-muted-foreground" />
                          <p className="text-sm text-foreground/80">{t('home.renovation.uploadHint')}</p>
                          <p className="text-xs text-muted-foreground">{t('home.renovation.formatHint')}</p>
                        </div>
                      )}
                    </div>
                    <input
                      ref={renovationFileInputRef}
                      type="file"
                      accept=".pdf,.pptx,.ppt"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setRenovationFile(file);
                          const ext = file.name.split('.').pop()?.toLowerCase();
                          if (ext === 'ppt' || ext === 'pptx') {
                            show({ message: t('home.messages.pptTip'), type: 'info' });
                          }
                        }
                        e.target.value = '';
                      }}
                      className="hidden"
                    />

                    <div className="flex items-center justify-between gap-3">
                      <label className="flex cursor-pointer items-center gap-2 group">
                        <span className="text-sm text-muted-foreground transition-colors group-hover:text-foreground">
                          {t('home.renovation.keepLayout')}
                        </span>
                        <div className="relative">
                          <input
                            type="checkbox"
                            checked={keepLayout}
                            onChange={(e) => setKeepLayout(e.target.checked)}
                            className="peer sr-only"
                          />
                          <div className="h-6 w-11 rounded-full bg-muted after:absolute after:start-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-border after:bg-background after:transition-all after:content-[''] peer-checked:bg-banana peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-banana/30 rtl:peer-checked:after:-translate-x-full" />
                        </div>
                      </label>
                      <Button
                        size="sm"
                        onClick={handleSubmit}
                        loading={isSubmitting || isGlobalLoading}
                        disabled={!renovationFile}
                      >
                        {t('common.next')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    {activeTab === 'idea' && (
                      <div className="mb-1 flex gap-1 border-b border-border/50">
                        {[false, true].map((report) => (
                          <button
                            type="button"
                            key={String(report)}
                            aria-pressed={reportMode === report}
                            disabled={isSubmitting || isGlobalLoading}
                            onClick={() => setReportMode(report)}
                            className={`-mb-px border-b-2 px-3 py-2 text-sm transition-colors ${
                              reportMode === report
                                ? 'border-banana text-foreground'
                                : 'border-transparent text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            {report ? t('home.actions.reportBuilder') : t('home.actions.freeInput')}
                          </button>
                        ))}
                      </div>
                    )}
                    {structured && (
                      <ReportForm
                        fields={reportFields}
                        zh={!!i18n.language?.startsWith('zh')}
                        disabled={isSubmitting || isGlobalLoading}
                        onChange={(fields) => {
                          setReportFields(fields);
                          if (!reportEdited) setReportPrompt(buildReportPrompt(fields, !!i18n.language?.startsWith('zh')));
                        }}
                        onRebuild={() => {
                          setReportEdited(false);
                          setReportPrompt(buildReportPrompt(reportFields, !!i18n.language?.startsWith('zh')));
                        }}
                      />
                    )}
                    <MarkdownTextarea
                      ref={textareaRef}
                      placeholder={tabConfig[activeTab].placeholder}
                      value={content}
                      onChange={setContent}
                      onPaste={handlePaste}
                      onFiles={handleImageFiles}
                      onDocumentFiles={handleDocumentFiles}
                      onSelectFromLibrary={() => setIsMaterialSelectorOpen(true)}
                      rows={activeTab === 'idea' ? 5 : 9}
                      className="border border-border bg-background/60 text-sm transition-colors focus-within:border-banana/70 md:text-base"
                      toolbarLeft={
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handlePaperclipClick}
                            className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95 touch-manipulation"
                            title={t('home.actions.selectFile')}
                          >
                            <Paperclip size={18} />
                          </button>
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setIsAspectRatioOpen(!isAspectRatioOpen)}
                              className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              title={i18n.language?.startsWith('zh') ? '画面比例' : 'Aspect Ratio'}
                            >
                              <span>{aspectRatio}</span>
                              <ChevronDown size={12} className={`transition-transform ${isAspectRatioOpen ? 'rotate-180' : ''}`} />
                            </button>
                            {isAspectRatioOpen && (
                              <>
                                <div className="fixed inset-0 z-40" onClick={() => setIsAspectRatioOpen(false)} />
                                <div className="absolute bottom-full left-0 z-50 mb-1 min-w-[80px] border border-border bg-popover py-1 shadow-md">
                                  {ASPECT_RATIO_OPTIONS.map((opt) => (
                                    <button
                                      key={opt.value}
                                      onClick={() => { setAspectRatio(opt.value); setIsAspectRatioOpen(false); }}
                                      className={`w-full px-3 py-1.5 text-left text-xs transition-colors hover:bg-muted ${
                                        aspectRatio === opt.value ? 'font-semibold text-banana' : 'text-foreground'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      }
                      toolbarRight={
                        <Button
                          size="sm"
                          onClick={handleSubmit}
                          loading={isSubmitting || isGlobalLoading}
                          disabled={
                            !content.trim() || (structured && !reportFields.topic.trim()) ||
                            isUploadingImage ||
                            referenceFiles.some(f => f.parse_status === 'pending' || f.parse_status === 'parsing')
                          }
                        >
                          {referenceFiles.some(f => f.parse_status === 'pending' || f.parse_status === 'parsing')
                            ? t('home.actions.parsing')
                            : t('common.next')}
                        </Button>
                      }
                    />
                  </>
                )}

                <div className="flex justify-start">
                  <button
                    type="button"
                    onClick={handleCreateBlank}
                    disabled={isSubmitting || isGlobalLoading}
                    title={t('home.actions.startBlankHint')}
                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-banana disabled:cursor-not-allowed disabled:opacity-50 md:text-sm touch-manipulation"
                  >
                    <FilePlus size={14} className="flex-shrink-0" />
                    <span>{t('home.actions.startBlank')}</span>
                    <ArrowRight size={14} className="flex-shrink-0" />
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.md"
                  onChange={handleFileSelect}
                  className="hidden"
                />

                <ReferenceFileList
                  files={referenceFiles}
                  onFileClick={setPreviewFileId}
                  onFileDelete={handleFileRemove}
                  onFileStatusChange={handleFileStatusChange}
                  deleteMode="remove"
                  showToast={show}
                />
              </div>
            )}
          </section>
        </div>
      </main>
      <ToastContainer />
      <MaterialGeneratorModal
        projectId={null}
        isOpen={isMaterialModalOpen}
        onClose={() => setIsMaterialModalOpen(false)}
      />
      <MaterialCenterModal
        isOpen={isMaterialCenterOpen}
        onClose={() => setIsMaterialCenterOpen(false)}
      />
      <MaterialSelector
        isOpen={isMaterialSelectorOpen}
        onClose={() => setIsMaterialSelectorOpen(false)}
        onSelect={handleMaterialSelect}
        multiple
      />
      <ReferenceFileSelector
        projectId={null}
        isOpen={isFileSelectorOpen}
        onClose={() => setIsFileSelectorOpen(false)}
        onSelect={handleFilesSelected}
        multiple={true}
        initialSelectedIds={selectedFileIds}
      />
      <FilePreviewModal fileId={previewFileId} onClose={() => setPreviewFileId(null)} />
      <Footer />
    </div>
  );
};

