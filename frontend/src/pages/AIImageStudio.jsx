import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { ArrowUpRight, BadgeCheck, Check, ChevronDown, Download, Eye, FolderOpen, ImagePlus, LoaderCircle, Palette, Plus, Search, SlidersHorizontal, Sparkles, Trash2, Type, Upload, X } from 'lucide-react';
import toastApi from 'react-hot-toast';
import api from '../api/axios';
import { ensureToken } from '../api/tokens';
import WorkspaceShell from '../components/WorkspaceShell';
import { Button } from '../components/ui';
import './AIImageStudio.css';

const DEFAULT_PROFILE = {
  brand_name: '',
  brand_voice: '',
  colors: ['#6D5DFC', '#49C8B5', '#F4C84A'],
  logo_url: null,
  include_text: false,
  typography_style: 'modern_sans',
};
const LOCAL_BRAND_PROFILE_KEY = 'morrow.image-studio.brand-profile.v1';
const CANVA_PENDING_IMAGE = 'morrow.canva.pending-image';
const POST_PENDING_IMAGE = 'morrow.image-studio.pending-post-image';
const LOCAL_LIBRARY_KEY = 'morrow.image-studio.library.v1';
const TYPOGRAPHY_OPTIONS = [
  { value: 'modern_sans', label: 'Modern Sans', detail: 'Clean & Tech', className: 'font-sans font-semibold' },
  { value: 'bold_display', label: 'Bold Display', detail: 'High-Impact Ads', className: 'font-sans font-black tracking-tight' },
  { value: 'elegant_serif', label: 'Elegant Serif', detail: 'Luxury & Editorial', className: 'font-serif italic' },
  { value: 'playful_rounded', label: 'Playful Rounded', detail: 'Friendly & Social', className: 'font-sans font-bold tracking-wide' },
];

const PROVIDER_LABELS = {
  pollinations: { name: 'Morrow Spark', detail: 'Fast concepts', description: 'Explore ideas quickly with expressive, social-ready visuals.' },
  gemini: { name: 'Morrow Plus', detail: 'Brand-guided', description: 'Create polished visuals guided by your brand and uploaded logo.' },
};

const CREATIVE_ENGINE_NAMES = { pollinations: 'Morrow Spark', gemini: 'Morrow Plus' };
const EXTERNAL_PROVIDER_NAME = /\b(?:Gemini|Google|Pollinations|OpenAI|Anthropic|Claude|Stability(?:\s+AI)?|Replicate|DALL[\s-]?E)\b/i;

function safeStudioMessage(message, fallback) {
  const text = typeof message === 'string' ? message.trim() : '';
  return text && !EXTERNAL_PROVIDER_NAME.test(text) ? text.replace(/^Morrow(?: Plus| Spark)?:\s*/i, '') : fallback;
}

function normalizeBrandProfile(value = {}) {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const rawColors = raw.colors ?? raw.brandColors;
  const colors = Array.isArray(rawColors)
    ? rawColors.filter((color) => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)).slice(0, 3).map((color) => color.toUpperCase())
    : [];
  const rawStyle = raw.typography_style ?? raw.typographyStyle ?? DEFAULT_PROFILE.typography_style;
  const typographyStyle = String(rawStyle).trim().toLowerCase().replace(/[\s-]+/g, '_');
  const includeText = raw.include_text ?? raw.includeText ?? false;
  const logo = raw.logo_url ?? raw.logo ?? null;
  return {
    ...DEFAULT_PROFILE,
    brand_name: typeof (raw.brand_name ?? raw.brandName) === 'string' ? (raw.brand_name ?? raw.brandName) : '',
    brand_voice: typeof (raw.brand_voice ?? raw.brandVoice) === 'string' ? (raw.brand_voice ?? raw.brandVoice) : '',
    colors: colors.length ? colors : [...DEFAULT_PROFILE.colors],
    logo_url: typeof logo === 'string' ? logo : typeof logo?.url === 'string' ? logo.url : null,
    include_text: includeText === true || String(includeText).toLowerCase() === 'true',
    typography_style: TYPOGRAPHY_OPTIONS.some((option) => option.value === typographyStyle) ? typographyStyle : DEFAULT_PROFILE.typography_style,
  };
}

function isBrandProfile(value) {
  return value && typeof value === 'object' && !Array.isArray(value) && (
    'brand_name' in value || 'brandName' in value || 'brand_voice' in value || 'brandVoice' in value ||
    'colors' in value || 'brandColors' in value || 'logo' in value || 'logo_url' in value
  );
}

function readLocalBrandProfile() {
  try {
    const keys = [LOCAL_BRAND_PROFILE_KEY];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key && /brand|kit/i.test(key) && !keys.includes(key)) keys.push(key);
    }
    for (const key of keys) {
      const stored = localStorage.getItem(key);
      if (!stored) continue;
      let parsed;
      try {
        parsed = JSON.parse(stored);
      } catch (error) {
        console.warn(`Skipping invalid saved profile data in "${key}".`, error);
        continue;
      }
      const candidate = parsed?.brandProfile || parsed?.brandKit || parsed?.profile || parsed;
      if (isBrandProfile(candidate)) return normalizeBrandProfile(candidate);
    }
  } catch (error) {
    console.error('Could not read the saved local Brand Kit:', error);
  }
  return null;
}

function saveLocalBrandProfile(profile) {
  try {
    localStorage.setItem(LOCAL_BRAND_PROFILE_KEY, JSON.stringify(normalizeBrandProfile(profile)));
  } catch (error) {
    console.error('Could not cache the saved Brand Kit locally:', error);
  }
}

function isProviderConfigured(state) {
  return typeof state?.configured === 'boolean' ? state.configured : Boolean(state?.available);
}

function readLocalLibrary() {
  try {
    const stored = JSON.parse(localStorage.getItem(LOCAL_LIBRARY_KEY) || '[]');
    return Array.isArray(stored) ? stored : [];
  } catch (error) {
    console.error('Could not read the local Image Library:', error);
    return [];
  }
}

function writeLocalLibrary(images) {
  localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify(images));
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Could not read the image file.'));
    reader.readAsDataURL(file);
  });
}

export default function AIImageStudio({ user, onLogout }) {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [providers, setProviders] = useState({});
  const [providersLoaded, setProvidersLoaded] = useState(false);
  const [providerStatusError, setProviderStatusError] = useState('');
  const [provider, setProvider] = useState('pollinations');
  const [prompt, setPrompt] = useState('');
  // Show the workspace immediately; settings and provider checks hydrate it in the background.
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [brandKitSaved, setBrandKitSaved] = useState(false);
  const [brandKitApplied, setBrandKitApplied] = useState(false);
  const [includeBrandKit, setIncludeBrandKit] = useState(true);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionLoading, setSuggestionLoading] = useState(false);
  const [suggestionError, setSuggestionError] = useState('');
  const [suggestionRefreshKey, setSuggestionRefreshKey] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [logoDragging, setLogoDragging] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [canvaStatus, setCanvaStatus] = useState({ configured: false, connected: false });
  const [canvaBusy, setCanvaBusy] = useState(false);
  const [editUrl, setEditUrl] = useState('');
  const [outputUrl, setOutputUrl] = useState('');
  const [outputFile, setOutputFile] = useState(null);
  const [outputMeta, setOutputMeta] = useState(null);
  const [savingImage, setSavingImage] = useState(false);
  const [savedOutputId, setSavedOutputId] = useState('');
  const [fontFamily, setFontFamily] = useState('Inter');
  const [libraryImages, setLibraryImages] = useState([]);
  const [libraryCount, setLibraryCount] = useState(0);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryWarning, setLibraryWarning] = useState('');
  const [deleteAllConfirm, setDeleteAllConfirm] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [studioTab, setStudioTab] = useState('generate');
  const [brandEditorOpen, setBrandEditorOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [visualStyle, setVisualStyle] = useState('Modern');
  const [logoPlacement, setLogoPlacement] = useState('bottom-right');
  const [librarySearch, setLibrarySearch] = useState('');
  const [libraryModelFilter, setLibraryModelFilter] = useState('all');
  const [libraryAspectFilter, setLibraryAspectFilter] = useState('all');
  const [libraryDateFilter, setLibraryDateFilter] = useState('all');
  const [selectedImage, setSelectedImage] = useState(null);
  const logoInput = useRef(null);
  const colors = profile.colors?.length ? profile.colors : DEFAULT_PROFILE.colors;
  const brandKitForced = provider === 'gemini';
  const shouldApplyBrandKit = includeBrandKit || brandKitForced;
  const toastBrand = provider === 'gemini' ? 'Morrow Plus' : provider === 'pollinations' ? 'Morrow Spark' : 'Morrow';
  const notifySuccess = (message) => toastApi.success(`${toastBrand}: ${safeStudioMessage(message, 'Your request is complete.')}`);
  const notifyError = (message, fallback = 'Unable to complete this action. Please try again.') => toastApi.error(`${toastBrand}: ${safeStudioMessage(message, fallback)}`);
  const toast = { success: notifySuccess, error: notifyError };

  const refreshLibrary = async () => {
    setLibraryLoading(true);
    const localImages = readLocalLibrary();
    try {
      const { data } = await api.get('/image-studio/images');
      const remoteImages = Array.isArray(data.images) ? data.images : [];
      setLibraryImages([...localImages, ...remoteImages].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
      setLibraryCount((data.count || remoteImages.length) + localImages.length);
      setLibraryWarning('');
    } catch (error) {
      setLibraryImages(localImages);
      setLibraryCount(localImages.length);
      setLibraryWarning('Cloud library is unavailable. Showing images saved on this device. Check your connection and refresh to try again.');
      toast.error(error.response?.data?.detail || 'Could not load cloud Image Library images. Showing images saved on this device.');
    } finally {
      setLibraryLoading(false);
    }
  };

  useEffect(() => { refreshLibrary(); }, []);

  useEffect(() => {
    let cancelled = false;
    const loadSettings = async () => {
      const [brandResult, providerResult, canvaResult] = await Promise.allSettled([
        api.get('/image-studio/brand-profile'),
        api.get('/image-studio/providers'),
        api.get('/canva/status'),
      ]);
      if (cancelled) return;

      const localProfile = readLocalBrandProfile();
      if (brandResult.status === 'fulfilled') {
        const remoteProfile = brandResult.value.data || {};
        const normalizedRemote = normalizeBrandProfile(remoteProfile);
        const isSaved = Boolean(remoteProfile.is_saved);
        setProfile(isSaved || !localProfile ? normalizedRemote : localProfile);
        setBrandKitSaved(isSaved || Boolean(localProfile));
        if (isSaved) saveLocalBrandProfile(normalizedRemote);
      } else if (localProfile) {
        setProfile(localProfile);
        setBrandKitSaved(true);
        toast.error(brandResult.reason.response?.data?.detail || 'Loaded your local Brand Kit; cloud sync is unavailable.');
      } else {
        toast.error(brandResult.reason.response?.data?.detail || 'Could not load your saved Brand Kit.');
      }

      if (providerResult.status === 'fulfilled') {
        const loadedProviders = providerResult.value.data.providers || {};
        setProviders(loadedProviders);
        setProvidersLoaded(true);
        setProviderStatusError('');
        if (!loadedProviders.pollinations?.available && isProviderConfigured(loadedProviders.gemini)) {
          setProvider('gemini');
        }
      } else {
        setProviderStatusError(providerResult.reason.response?.data?.detail || 'Could not check image generation providers.');
        toast.error(providerResult.reason.response?.data?.detail || 'Could not check image generation providers.');
      }

      if (canvaResult.status === 'fulfilled') {
        setCanvaStatus(canvaResult.value.data || { configured: false, connected: false });
      } else {
        setCanvaStatus({ configured: false, connected: false });
      }

      const params = new URLSearchParams(window.location.search);
      if (params.get('canva_connected') === 'true') toast.success('Canva is connected.');
      if (params.get('canva_connected') === 'false') toast.error('Canva connection could not be completed.');
      if (params.has('canva_connected')) {
        params.delete('canva_connected');
        params.delete('canva_error');
        const query = params.toString();
        window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
      }
    };
    loadSettings()
      .catch((error) => {
        if (!cancelled) toast.error(error.response?.data?.detail || 'Could not load Image Studio settings.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem(CANVA_PENDING_IMAGE);
    if (!saved) return;
    try {
      const { dataUrl, name, type } = JSON.parse(saved);
      fetch(dataUrl)
        .then((response) => response.blob())
        .then((blob) => {
          const file = new File([blob], name, { type: type || blob.type || 'image/png' });
          setOutputFile(file);
          setOutputMeta({ prompt: '', provider, brandColors: [] });
          setSavedOutputId('');
          setOutputUrl(URL.createObjectURL(file));
          sessionStorage.removeItem(CANVA_PENDING_IMAGE);
        })
        .catch(() => sessionStorage.removeItem(CANVA_PENDING_IMAGE));
    } catch {
      sessionStorage.removeItem(CANVA_PENDING_IMAGE);
    }
  }, []);

  useEffect(() => () => {
    if (outputUrl) URL.revokeObjectURL(outputUrl);
  }, [outputUrl]);

  const updateProfile = (patch) => {
    setProfile((current) => ({ ...current, ...patch }));
    setBrandKitSaved(false);
    setBrandKitApplied(false);
  };
  const updateColor = (index, value) => updateProfile({ colors: colors.map((color, i) => i === index ? value.toUpperCase() : color) });
  const addBrandColor = () => {
    if (colors.length >= 3) return;
    const nextColor = DEFAULT_PROFILE.colors[colors.length] || '#713BFA';
    updateProfile({ colors: [...colors, nextColor] });
  };
  const removeBrandColor = (index) => {
    if (colors.length <= 1) return;
    updateProfile({ colors: colors.filter((_, colorIndex) => colorIndex !== index) });
  };

  useEffect(() => {
    if (!brandKitSaved) {
      setSuggestions([]);
      setSuggestionError('');
      return undefined;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSuggestionLoading(true);
      setSuggestionError('');
      try {
        const { data } = await api.post('/image-studio/suggestions');
        if (!cancelled) setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
      } catch (error) {
        if (!cancelled) {
          setSuggestions([]);
          setSuggestionError(error.response?.data?.detail || 'Could not load brand suggestions.');
        }
      } finally {
        if (!cancelled) setSuggestionLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [brandKitSaved, suggestionRefreshKey]);

  const saveBrandKit = async (event) => {
    event?.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.put('/image-studio/brand-profile', {
        brand_name: profile.brand_name,
        brand_voice: profile.brand_voice,
        colors,
        include_text: profile.include_text,
        typography_style: profile.typography_style,
      });
      const savedProfile = { ...data.profile };
      delete savedProfile.is_saved;
      const normalized = normalizeBrandProfile(savedProfile);
      setProfile(normalized);
      saveLocalBrandProfile(normalized);
      setBrandKitSaved(true);
      setBrandKitApplied(false);
      toast.success('Brand kit saved.');
      setBrandEditorOpen(false);
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not save your brand kit.');
    } finally {
      setSaving(false);
    }
  };

  const uploadLogoFile = async (file) => {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    setUploading(true);
    try {
      const { data } = await api.post('/image-studio/logo', form);
      setProfile((current) => ({ ...current, logo_url: data.logo_url }));
      setBrandKitApplied(false);
      setSuggestionRefreshKey((current) => current + 1);
      toast.success('Logo uploaded.');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not upload that logo.');
    } finally {
      setUploading(false);
    }
  };

  const uploadLogo = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    uploadLogoFile(file);
  };

  const dropLogo = (event) => {
    event.preventDefault();
    setLogoDragging(false);
    uploadLogoFile(event.dataTransfer.files?.[0]);
  };

  const removeLogo = async () => {
    try {
      await api.delete('/image-studio/logo');
      setProfile((current) => ({ ...current, logo_url: null }));
      setBrandKitApplied(false);
      setSuggestionRefreshKey((current) => current + 1);
      toast.success('Logo removed.');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not remove the logo.');
    }
  };

  const saveToLibrary = async () => {
    if (!outputFile || savingImage || savedOutputId || deletingAll) return;
    const meta = outputMeta || { prompt: prompt.trim(), provider, brandColors: [] };
    setSavingImage(true);
    try {
      const form = new FormData();
      form.append('file', outputFile, outputFile.name || 'morrow-image.png');
      form.append('prompt', meta.prompt || 'Generated image');
      form.append('provider', meta.provider || provider);
      form.append('brand_colors', JSON.stringify(meta.brandColors || []));
      form.append('aspect_ratio', meta.aspectRatio || aspectRatio);
      form.append('visual_style', meta.visualStyle || visualStyle);
      const { data } = await api.post('/image-studio/images', form);
      const image = data.image;
      setLibraryImages((current) => [image, ...current.filter((item) => item.id !== image.id)].slice(0, 100));
      setLibraryCount((current) => current + 1);
      setSavedOutputId(image.id);
      toast.success('Image saved to your library.');
    } catch (error) {
      try {
        const dataUrl = await fileToDataUrl(outputFile);
        const localImage = {
          id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          url: dataUrl,
          prompt: meta.prompt || 'Generated image',
          provider: meta.provider || provider,
          brand_colors: meta.brandColors || [],
          aspect_ratio: meta.aspectRatio || aspectRatio,
          visual_style: meta.visualStyle || visualStyle,
          created_at: new Date().toISOString(),
        };
        const localImages = [localImage, ...readLocalLibrary()].slice(0, 12);
        writeLocalLibrary(localImages);
        setLibraryImages((current) => [localImage, ...current.filter((item) => item.id !== localImage.id)].slice(0, 100));
        setLibraryCount((current) => current + 1);
        setSavedOutputId(localImage.id);
        toast.success('Saved on this device. Cloud sync is currently unavailable.');
      } catch (localError) {
        toast.error(localError.message || error.response?.data?.detail || 'Could not save this image.');
      }
    } finally {
      setSavingImage(false);
    }
  };

  const useImageInPost = (image) => {
    if (image.id && !image.id.startsWith('local-')) {
      navigate('/create', { state: { imageStudioImage: image } });
      return;
    }
    try {
      sessionStorage.setItem(POST_PENDING_IMAGE, JSON.stringify({
        url: image.url,
        prompt: image.prompt || '',
        provider: image.provider || '',
      }));
      navigate('/create', { state: { imageStudioSessionKey: POST_PENDING_IMAGE } });
    } catch (error) {
      toast.error(error.message || 'Could not prepare this image for your post.');
    }
  };

  const useCurrentImageInPost = async () => {
    if (!outputFile) return;
    if (savedOutputId && !savedOutputId.startsWith('local-')) {
      useImageInPost({
        id: savedOutputId,
        prompt: outputMeta?.prompt || prompt.trim(),
        provider: outputMeta?.provider || provider,
      });
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(outputFile);
      useImageInPost({
        id: '',
        url: dataUrl,
        prompt: outputMeta?.prompt || prompt.trim(),
        provider: outputMeta?.provider || provider,
      });
    } catch (error) {
      toast.error(error.message || 'Could not prepare this image for your post.');
    }
  };

  const generate = async (event) => {
    event?.preventDefault?.();
    if (deletingAll) return;
    if (!prompt.trim()) return toast.error('Describe the image you want to create.');
    if (!ensureToken()) return;
    setGenerating(true);
    setBrandKitApplied(false);
    setEditUrl('');
    try {
      const { data: saved } = await api.put('/image-studio/brand-profile', {
        brand_name: profile.brand_name,
        brand_voice: profile.brand_voice,
        colors,
        include_text: profile.include_text,
        typography_style: profile.typography_style,
      });
      const savedProfile = { ...saved.profile };
      delete savedProfile.is_saved;
      const normalized = normalizeBrandProfile(savedProfile);
      setProfile(normalized);
      saveLocalBrandProfile(normalized);
      setBrandKitSaved(true);
      const form = new FormData();
      const generationPrompt = `${prompt.trim()}\n\nVisual direction: ${visualStyle}. Compose for a ${aspectRatio} aspect ratio${profile.include_text ? ` and use ${TYPOGRAPHY_OPTIONS.find((item) => item.value === profile.typography_style)?.label || 'Modern Sans'} typography in a ${fontFamily} typeface` : ', with no text overlay'}.`;
      form.append('prompt', generationPrompt);
      form.append('provider', provider);
      form.append('apply_brand_kit', String(shouldApplyBrandKit));
      form.append('aspect_ratio', aspectRatio);
      form.append('logo_placement', logoPlacement);
      const result = await api.post('/image-studio/generate', form, { responseType: 'blob', timeout: 200000 });
      const file = new File([result.data], 'morrow-branded-image.png', { type: result.headers['content-type'] || 'image/png' });
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      setOutputFile(file);
      setOutputUrl(URL.createObjectURL(file));
      setOutputMeta({ prompt: generationPrompt, provider, brandColors: shouldApplyBrandKit ? colors.slice(0, 3) : [], aspectRatio, visualStyle });
      setSavedOutputId('');
      setBrandKitApplied(shouldApplyBrandKit);
      toastApi.success('Morrow: Your visual is ready to use.');
    } catch (error) {
      if (error.response?.status === 429) {
        toastApi.error(`${toastBrand}: Image generation limit reached due to high demand. Please wait a moment and try again.`);
      } else {
        toastApi.error('Morrow: Unable to generate your image right now. Please try again.');
      }
    } finally {
      setGenerating(false);
    }
  };

  const connectCanva = async () => {
    try {
      if (outputFile) {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(outputFile);
        });
        sessionStorage.setItem(CANVA_PENDING_IMAGE, JSON.stringify({ dataUrl, name: outputFile.name, type: outputFile.type }));
      }
      const { data } = await api.get('/canva/connect', { params: { return_to: '/image-studio' } });
      window.location.assign(data.auth_url);
    } catch (error) {
      sessionStorage.removeItem(CANVA_PENDING_IMAGE);
      toast.error(error.response?.data?.detail || 'Could not connect to Canva.');
    }
  };

  const makeEditable = async () => {
    if (!outputFile) return;
    if (!canvaStatus.connected) return connectCanva();
    const canvaWindow = window.open('about:blank', '_blank');
    if (canvaWindow) canvaWindow.opener = null;
    const form = new FormData();
    form.append('image', outputFile, outputFile.name);
    setCanvaBusy(true);
    try {
      const { data } = await api.post('/canva/make-editable', form, { timeout: 180000 });
      setEditUrl(data.edit_url);
      if (canvaWindow) canvaWindow.location.href = data.edit_url;
      toast.success('Your image is on a Canva canvas.');
    } catch (error) {
      canvaWindow?.close();
      toast.error(error.response?.data?.detail || error.message || 'Canva could not prepare this image.');
    } finally {
      setCanvaBusy(false);
    }
  };

  const makeLibraryImageEditable = async (image) => {
    if (!canvaStatus.connected) {
      try {
        const response = await fetch(image.url);
        const blob = await response.blob();
        const file = new File([blob], 'morrow-library-image.png', { type: blob.type || 'image/png' });
        const dataUrl = await fileToDataUrl(file);
        sessionStorage.setItem(CANVA_PENDING_IMAGE, JSON.stringify({ dataUrl, name: file.name, type: file.type }));
        const { data } = await api.get('/canva/connect', { params: { return_to: '/image-studio' } });
        window.location.assign(data.auth_url);
      } catch (error) {
        toast.error(error.message || 'Could not prepare this image for Canva.');
      }
      return;
    }
    const canvaWindow = window.open('about:blank', '_blank');
    if (canvaWindow) canvaWindow.opener = null;
    setCanvaBusy(true);
    try {
      const response = await fetch(image.url);
      if (!response.ok) throw new Error('Could not load this library image.');
      const blob = await response.blob();
      const file = new File([blob], 'morrow-library-image.png', { type: blob.type || 'image/png' });
      const form = new FormData();
      form.append('image', file, file.name);
      const { data } = await api.post('/canva/make-editable', form, { timeout: 180000 });
      if (canvaWindow) canvaWindow.location.href = data.edit_url;
      else window.open(data.edit_url, '_blank', 'noopener,noreferrer');
      toast.success('Your image is on a Canva canvas.');
    } catch (error) {
      canvaWindow?.close();
      toast.error(error.response?.data?.detail || error.message || 'Canva could not prepare this image.');
    } finally {
      setCanvaBusy(false);
    }
  };

  const deleteLibraryImage = async (image) => {
    if (!window.confirm('Delete this image from your Image Library?')) return;
    try {
      if (image.id.startsWith('local-')) {
        writeLocalLibrary(readLocalLibrary().filter((item) => item.id !== image.id));
      } else {
        await api.delete(`/image-studio/images/${image.id}`);
      }
      setLibraryImages((current) => current.filter((item) => item.id !== image.id));
      setLibraryCount((current) => Math.max(0, current - 1));
      if (savedOutputId === image.id) setSavedOutputId('');
      toast.success('Image removed from your library.');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not delete this image.');
    }
  };

  const deleteAllImages = async () => {
    setDeletingAll(true);
    try {
      const { data } = await api.delete('/image-studio/images');
      let localStorageError = null;
      try {
        writeLocalLibrary([]);
      } catch (error) {
        localStorageError = error;
      }
      const remainingLocal = localStorageError ? readLocalLibrary() : [];
      setLibraryImages(remainingLocal);
      setLibraryCount(remainingLocal.length);
      if (!remainingLocal.some((image) => image.id === savedOutputId)) setSavedOutputId('');
      setDeleteAllConfirm(false);
      if (localStorageError) {
        toast.error(`Cloud images were deleted, but local copies could not be cleared: ${localStorageError.message}`);
      } else {
        toast.success(`${data.deleted || 0} cloud images and local copies deleted.`);
      }
    } catch (error) {
      const localImages = readLocalLibrary();
      if (localImages.length) {
        try {
          writeLocalLibrary([]);
          setLibraryImages((current) => current.filter((image) => !image.id.startsWith('local-')));
          setLibraryCount((current) => Math.max(0, current - localImages.length));
          setDeleteAllConfirm(false);
          toast.error(`Cloud images could not be deleted, but ${localImages.length} device-only image(s) were removed.`);
        } catch (localError) {
          toast.error(localError.message || error.response?.data?.detail || 'Could not delete all images.');
        }
      } else {
        toast.error(error.response?.data?.detail || 'Could not delete all cloud images. Your library was left unchanged.');
      }
    } finally {
      setDeletingAll(false);
    }
  };

  const pollinations = providers.pollinations || {};
  const gemini = providers.gemini || {};
  const selectedProviderConfigured = isProviderConfigured(providers[provider]);
  const filteredLibraryImages = libraryImages.filter((image) => {
    const matchesSearch = !librarySearch.trim() || (image.prompt || '').toLowerCase().includes(librarySearch.trim().toLowerCase());
    const matchesModel = libraryModelFilter === 'all' || image.provider === libraryModelFilter;
    const matchesAspect = libraryAspectFilter === 'all' || (image.aspect_ratio || '1:1') === libraryAspectFilter;
    const cutoff = libraryDateFilter === 'all' ? 0 : Date.now() - Number(libraryDateFilter) * 86400000;
    const matchesDate = !cutoff || !image.created_at || new Date(image.created_at).getTime() >= cutoff;
    return matchesSearch && matchesModel && matchesAspect && matchesDate;
  });

  return (
    <WorkspaceShell user={user} onLogout={onLogout} active="image-studio">
      <div className="m-page ais-page">
        <header className="ais-studio-banner">
          <div className="ais-studio-banner__top">
            <div className="ais-studio-banner__identity">
              <span className="ais-studio-banner__icon"><Sparkles size={21} /></span>
              <div><span className="ais-studio-banner__eyebrow">MORROW CREATIVE WORKSPACE</span><h1>AI Image Studio</h1><p>Create stunning on-brand visuals with AI.</p></div>
            </div>
            <div className="ais-studio-banner__actions">
              <span className={`ais-kit-status ${brandKitApplied ? 'is-applied' : brandKitSaved ? 'is-saved' : 'is-unsaved'}`}><BadgeCheck size={15} />{brandKitApplied ? 'Brand Kit applied' : brandKitSaved ? 'Brand Kit active' : 'Set up Brand Kit'}</span>
              {canvaStatus.connected ? <span className="ais-connected"><span /> Canva connected</span> : <div className="ais-canva-action"><Button variant="secondary" icon={ImagePlus} disabled={!canvaStatus.configured} onClick={connectCanva}>Connect Canva</Button>{!canvaStatus.configured && <small>Canva integration is not set up here yet.</small>}</div>}
            </div>
          </div>
          <nav className="ais-tabs" aria-label="Image Studio sections">
            <button type="button" className={studioTab === 'generate' ? 'is-active' : ''} aria-current={studioTab === 'generate' ? 'page' : undefined} onClick={() => setStudioTab('generate')}><Sparkles size={16} /> Generate Image</button>
            <button type="button" className={studioTab === 'creations' ? 'is-active' : ''} aria-current={studioTab === 'creations' ? 'page' : undefined} onClick={() => setStudioTab('creations')}><FolderOpen size={16} /> My Creations <span>{libraryCount}</span></button>
          </nav>
        </header>

        {loading ? <div className="ais-loading" role="status"><LoaderCircle className="ais-spin" /> Loading your studio…</div> : studioTab === 'generate' ? (
          <div className="ais-layout">
            <div className="ais-controls">
              <section className="ais-panel ais-brand-summary">
                <div className="ais-brand-summary__identity">{profile.logo_url ? <span className="ais-brand-summary__mark ais-brand-summary__logo"><Palette size={18} /><img src={profile.logo_url} alt="" onError={(event) => { event.currentTarget.style.display = 'none'; }} /></span> : <span className="ais-brand-summary__mark"><Palette size={18} /></span>}<div><small>BRAND KIT</small><strong>{profile.brand_name || 'Your brand'}</strong><span>{brandKitSaved ? 'Active and ready' : 'Add your brand details'}</span></div></div>
                <div className="ais-brand-summary__colors" aria-label="Brand colors">{colors.slice(0, 3).map((color, index) => <i key={`${color}-${index}`} style={{ backgroundColor: color }} title={color} />)}</div>
                <Button variant="secondary" size="sm" icon={Palette} onClick={() => setBrandEditorOpen(true)}>{brandKitSaved ? 'Edit Brand Kit' : 'Set up Brand Kit'}</Button>
                {brandKitSaved && <button type="button" className="ais-apply-toggle" role="switch" aria-checked={shouldApplyBrandKit} disabled={brandKitForced} onClick={() => setIncludeBrandKit((current) => !current)}><span>Apply Brand Kit</span><i aria-hidden="true" /></button>}
              </section>

              <form className="ais-panel ais-create-panel" onSubmit={generate}>
                <div className="ais-panel-heading"><span className="ais-heading-icon ais-spark-icon"><Sparkles size={18} /></span><div><h2>Describe your idea</h2><p>Start with the visual you have in mind.</p></div></div>
                <label className="ais-field"><span>Your image prompt</span><textarea rows="5" value={prompt} maxLength={600} onChange={(event) => setPrompt(event.target.value)} placeholder="Describe the visual you want to create…" /><small className="ais-char-count">{prompt.length}/600</small></label>
                <div className="ais-suggestions"><div className="ais-suggestions__heading"><Sparkles size={14} /><span>Start with an idea</span></div><div className="ais-suggestion-list">{['Instagram Campaign', 'Product Launch', 'Event Poster', 'Product Advertisement'].map((idea) => <button key={idea} type="button" onClick={() => setPrompt(`${idea}: `)}>{idea}</button>)}</div>{brandKitSaved && suggestionLoading && <span className="ais-suggestions__status"><LoaderCircle size={13} className="ais-spin" /> Finding ideas for {profile.brand_name || 'your brand'}…</span>}{suggestions.length > 0 && <div className="ais-suggestion-list ais-suggestion-list--smart">{suggestions.map((idea, index) => <button key={`${idea}-${index}`} type="button" onClick={() => setPrompt(idea)}>{idea}</button>)}</div>}{suggestionError && <span className="ais-suggestions__error">{suggestionError}</span>}</div>

              <fieldset className="ais-setting-group"><legend>AI model</legend><div className="ais-provider-grid">{Object.entries(PROVIDER_LABELS).map(([key, item]) => { const state = providers[key] || {}; return <button key={key} type="button" className={`ais-provider ${provider === key ? 'is-selected' : ''}`} onClick={() => setProvider(key)} disabled={!isProviderConfigured(state)} aria-pressed={provider === key}><span className="ais-provider-radio" /><span className="ais-provider-copy"><strong>{item.name}</strong><span>{item.detail}</span><small>{isProviderConfigured(state) ? item.description : state.reason || 'Unavailable in this workspace. Ask your admin to enable it.'}</small></span><Sparkles className="ais-provider-spark" size={16} aria-hidden="true" /></button>; })}</div></fieldset>
              {providerStatusError ? <p className="ais-provider-warning">{providerStatusError}</p> : providersLoaded && !isProviderConfigured(pollinations) && !isProviderConfigured(gemini) && <p className="ais-provider-warning">Image creation isn’t enabled for this workspace yet. Ask your workspace admin to set it up.</p>}

                <div className="ais-settings-grid"><fieldset className="ais-setting-group"><legend>Aspect ratio</legend><div className="ais-ratio-options">{['1:1', '4:5', '16:9', '9:16'].map((ratio) => <button key={ratio} type="button" className={aspectRatio === ratio ? 'is-selected' : ''} aria-pressed={aspectRatio === ratio} onClick={() => setAspectRatio(ratio)}><i className={`ais-ratio-icon ais-ratio-icon--${ratio.replace(':', '-')}`} />{ratio}</button>)}</div></fieldset><label className="ais-field ais-style-field"><span>Visual style</span><select value={visualStyle} onChange={(event) => setVisualStyle(event.target.value)}>{['Modern', 'Editorial', 'Minimal', 'Photographic', '3D', 'Illustrated'].map((style) => <option key={style}>{style}</option>)}</select></label></div>

                <button type="button" className="ais-advanced-trigger" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen((current) => !current)}><SlidersHorizontal size={15} /> Advanced settings <ChevronDown size={15} className={advancedOpen ? 'is-open' : ''} /></button>
                {advancedOpen && <div className="ais-advanced-panel"><div className="ais-advanced-row"><span>Typography &amp; text</span><div className="ais-segmented"><button type="button" className={!profile.include_text ? 'is-selected' : ''} onClick={() => updateProfile({ include_text: false })}>No text</button><button type="button" className={profile.include_text ? 'is-selected' : ''} onClick={() => updateProfile({ include_text: true })}>Include text</button></div></div>{profile.include_text && <><label className="ais-field"><span>Typography style</span><select value={profile.typography_style} onChange={(event) => updateProfile({ typography_style: event.target.value })}>{TYPOGRAPHY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label className="ais-field"><span>Font family</span><select value={fontFamily} onChange={(event) => setFontFamily(event.target.value)}>{["Inter", "DM Sans", "Poppins", "Montserrat", "Playfair Display"].map((font) => <option key={font}>{font}</option>)}</select></label></>}{shouldApplyBrandKit && profile.logo_url && <label className="ais-field"><span>Logo placement</span><select value={logoPlacement} onChange={(event) => setLogoPlacement(event.target.value)}><option value="top-left">Top left</option><option value="top-right">Top right</option><option value="bottom-left">Bottom left</option><option value="bottom-right">Bottom right</option></select></label>}</div>}

                <Button type="submit" variant="primary" icon={generating ? LoaderCircle : Sparkles} disabled={generating || deletingAll || !prompt.trim() || !selectedProviderConfigured} className={`ais-generate-button ${generating ? 'is-generating' : ''}`}>{generating ? 'Creating your image…' : 'Generate image'}</Button>
                <p className="ais-privacy-note">Your prompt and brand settings guide the image. You can save results to My Creations.</p>
              </form>
            </div>

            <section className={`ais-panel ais-result-panel ${outputUrl ? 'has-result' : ''} ${generating ? 'is-loading' : ''}`} aria-live="polite">
              {generating ? <div className="ais-generation-state"><span className="ais-generation-orbit"><Sparkles size={23} /></span><h2>Creating your image</h2><p>Morrow is bringing your idea to life…</p><span className="ais-progress-track"><i /></span></div> : outputUrl ? <><div className="ais-result-head"><div><span className="ais-result-kicker">YOUR CREATION</span><h2>Ready to continue</h2></div><span className="ais-result-meta">{CREATIVE_ENGINE_NAMES[outputMeta?.provider || provider]} · {outputMeta?.aspectRatio || aspectRatio}</span></div><img className="ais-result-image" src={outputUrl} alt={outputMeta?.prompt || 'Generated image'} /><div className="ais-result-actions"><Button variant="primary" icon={savingImage ? LoaderCircle : savedOutputId ? Check : FolderOpen} disabled={savingImage || deletingAll || Boolean(savedOutputId)} onClick={saveToLibrary}>{savedOutputId ? 'Saved to Library' : savingImage ? 'Saving…' : 'Save to Library'}</Button><a className="ais-download-button" href={outputUrl} download="morrow-image.png"><Download size={16} /> Download</a><Button variant="secondary" icon={ArrowUpRight} onClick={useCurrentImageInPost}>Use in post</Button><Button variant="secondary" icon={Sparkles} disabled={generating || deletingAll || !prompt.trim() || !selectedProviderConfigured} onClick={() => generate()}>Create variation</Button>{canvaStatus.configured && <Button variant={canvaStatus.connected ? 'primary' : 'secondary'} icon={canvaBusy ? LoaderCircle : ImagePlus} onClick={makeEditable} disabled={canvaBusy}>{canvaBusy ? 'Opening Canva…' : canvaStatus.connected ? 'Edit in Canva' : 'Connect Canva'}</Button>}</div>{editUrl && <a className="ais-canva-note" href={editUrl} target="_blank" rel="noreferrer">Open your Canva design <ArrowUpRight size={14} /></a>}</> : <div className="ais-empty"><div className="ais-empty-art"><ImagePlus size={25} /></div><span className="ais-result-kicker">YOUR CREATIVE SPACE</span><h2>Your image will appear here</h2><p>Write a prompt and choose a style to see your next visual take shape.</p><div className="ais-empty-meta"><span>{aspectRatio} ratio</span><span>{visualStyle} style</span><span>{provider === 'gemini' ? 'Morrow Plus' : 'Morrow Spark'}</span></div></div>}
            </section>
          </div>
        ) : (
          <section className="ais-panel ais-library-panel" aria-labelledby="ais-library-title">
            <div className="ais-library-heading"><div><span className="ais-result-kicker">YOUR WORKSPACE</span><h2 id="ais-library-title">My Creations</h2><p>Generated images saved to your library.</p></div><div className="ais-library-heading__actions"><span className="ais-library-count">{libraryCount} saved</span>{libraryCount > 0 && (deleteAllConfirm ? <div className="ais-delete-all-confirm" role="group" aria-label="Confirm deleting all images"><strong>Delete all saved images?</strong><button type="button" onClick={deleteAllImages} disabled={deletingAll}>{deletingAll ? 'Deleting…' : 'Confirm'}</button><button type="button" onClick={() => setDeleteAllConfirm(false)} disabled={deletingAll}>Cancel</button></div> : <button type="button" className="ais-delete-all" onClick={() => setDeleteAllConfirm(true)}>Delete all</button>)}</div></div>
            {libraryWarning && <div className="ais-library-warning" role="status"><span>{libraryWarning}</span><button type="button" onClick={refreshLibrary} disabled={libraryLoading}>{libraryLoading ? 'Refreshing…' : 'Refresh library'}</button></div>}
            <div className="ais-library-toolbar"><label className="ais-library-search"><Search size={16} /><input value={librarySearch} onChange={(event) => setLibrarySearch(event.target.value)} placeholder="Search your images" /></label><label><span>Date</span><select value={libraryDateFilter} onChange={(event) => setLibraryDateFilter(event.target.value)}><option value="all">Any time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select></label><label><span>Model</span><select value={libraryModelFilter} onChange={(event) => setLibraryModelFilter(event.target.value)}><option value="all">All models</option><option value="pollinations">Morrow Spark</option><option value="gemini">Morrow Plus</option></select></label><label><span>Ratio</span><select value={libraryAspectFilter} onChange={(event) => setLibraryAspectFilter(event.target.value)}><option value="all">All ratios</option>{['1:1', '4:5', '16:9', '9:16'].map((ratio) => <option key={ratio}>{ratio}</option>)}</select></label></div>
            {libraryLoading ? <div className="ais-library-empty"><LoaderCircle size={18} className="ais-spin" /> Loading saved images…</div> : filteredLibraryImages.length ? <div className="ais-library-grid">{filteredLibraryImages.map((image) => <article className="ais-library-card" key={image.id}><button type="button" className="ais-library-preview" onClick={() => setSelectedImage(image)} aria-label={`View ${image.prompt || 'saved image'} details`}><img src={image.url} alt={image.prompt || 'Generated image'} loading="lazy" /><span className="ais-library-use-overlay"><Eye size={15} /> View details</span></button><div className="ais-library-card__info"><strong>{image.prompt?.split('\n')[0] || 'Generated image'}</strong><span>{CREATIVE_ENGINE_NAMES[image.provider] || 'Morrow Image'} · {image.created_at ? new Date(image.created_at).toLocaleDateString() : 'Saved'}</span></div><div className="ais-library-card__actions"><button type="button" onClick={() => setSelectedImage(image)} aria-label="View details"><Eye size={15} /></button><a href={image.url} download aria-label="Download image"><Download size={15} /></a><button type="button" onClick={() => deleteLibraryImage(image)} aria-label="Delete image"><Trash2 size={15} /></button></div></article>)}</div> : <div className="ais-library-empty"><span className="ais-empty-gallery-icon"><FolderOpen size={20} /></span><div><strong>{libraryImages.length ? 'No images match these filters' : 'Your creative library is ready'}</strong><p>{libraryImages.length ? 'Try adjusting your search or filters.' : 'Images you generate and save will appear here.'}</p>{!libraryImages.length && <button type="button" onClick={() => setStudioTab('generate')}><Sparkles size={15} /> Generate your first image</button>}</div></div>}
          </section>
        )}

        {brandEditorOpen && createPortal(<div className="ais-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setBrandEditorOpen(false); }}><section className="ais-modal" role="dialog" aria-modal="true" aria-labelledby="ais-brand-modal-title"><header><div><span className="ais-result-kicker">BRAND SETTINGS</span><h2 id="ais-brand-modal-title">Edit Brand Kit</h2><p>Keep generated visuals consistent with your identity.</p></div><button type="button" className="ais-modal-close" onClick={() => setBrandEditorOpen(false)} aria-label="Close Brand Kit editor"><X size={19} /></button></header><form onSubmit={async (event) => { await saveBrandKit(event); }} className="ais-brand-form"><label className="ais-field"><span>Brand name</span><input value={profile.brand_name} maxLength={120} onChange={(event) => updateProfile({ brand_name: event.target.value })} placeholder="e.g. Sunday Studio" /></label><div className="ais-field"><span>Brand colors</span><div className="ais-colors">{colors.map((color, index) => <div className="ais-color" key={index}><input aria-label={'Choose brand color ' + (index + 1)} type="color" value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#6D5DFC'} onChange={(event) => updateColor(index, event.target.value)} /><input className="ais-color__hex" aria-label={'Brand color ' + (index + 1) + ' hex'} value={color} maxLength={7} onChange={(event) => updateColor(index, event.target.value)} /><button type="button" className="ais-color__remove" aria-label={'Remove brand color ' + (index + 1)} title={colors.length === 1 ? 'Keep at least one brand color' : 'Remove this color'} disabled={colors.length <= 1} onClick={() => removeBrandColor(index)}><Trash2 size={14} /></button></div>)}{colors.length < 3 && <button type="button" className="ais-add-color" onClick={addBrandColor}><Plus size={14} /> Add color</button>}</div></div><label className="ais-field"><span>Brand voice</span><textarea rows="3" maxLength={600} value={profile.brand_voice} onChange={(event) => updateProfile({ brand_voice: event.target.value })} placeholder="Describe the mood, tone, and visual personality of your brand…" /><small className="ais-char-count">{profile.brand_voice.length}/600</small></label><div className="ais-field"><span>Logo</span>{profile.logo_url ? <div className="ais-logo-preview"><img src={profile.logo_url} alt="Uploaded brand logo" /><Button type="button" size="sm" variant="secondary" icon={Trash2} onClick={removeLogo}>Remove</Button></div> : <button type="button" className={`ais-upload ${logoDragging ? 'is-dragging' : ''}`} onClick={() => logoInput.current?.click()} onDragOver={(event) => { event.preventDefault(); setLogoDragging(true); }} onDragLeave={() => setLogoDragging(false)} onDrop={dropLogo} disabled={uploading}><span className="ais-upload-icon">{uploading ? <LoaderCircle size={19} className="ais-spin" /> : <Upload size={19} />}</span><strong>{uploading ? 'Uploading logo…' : 'Upload your logo'}</strong><small>PNG, JPG or WebP · up to 5 MB</small></button>}<input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadLogo} hidden /></div><div className="ais-modal-actions"><Button type="button" variant="secondary" onClick={() => setBrandEditorOpen(false)}>Cancel</Button><Button type="submit" variant="primary" icon={saving ? LoaderCircle : BadgeCheck} disabled={saving || uploading} className={`ais-save-button ${saving ? 'is-saving' : ''}`}>{saving ? 'Saving…' : 'Save Brand Kit'}</Button></div></form></section></div>, document.body)}

        {selectedImage && createPortal(<div className="ais-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedImage(null); }}><section className="ais-image-modal" role="dialog" aria-modal="true" aria-labelledby="ais-image-modal-title"><button type="button" className="ais-modal-close" onClick={() => setSelectedImage(null)} aria-label="Close image details"><X size={19} /></button><img src={selectedImage.url} alt={selectedImage.prompt || 'Generated image'} /><div className="ais-image-modal__details"><span className="ais-result-kicker">SAVED CREATION</span><h2 id="ais-image-modal-title">{selectedImage.prompt?.split('\n')[0] || 'Generated image'}</h2><p>{CREATIVE_ENGINE_NAMES[selectedImage.provider] || 'Morrow Image'} · {selectedImage.aspect_ratio || '1:1'} · {selectedImage.visual_style || 'Modern'} · {selectedImage.created_at ? new Date(selectedImage.created_at).toLocaleDateString() : 'Saved'}</p><div className="ais-result-actions"><a className="ais-download-button" href={selectedImage.url} download><Download size={16} /> Download</a>{canvaStatus.configured && <Button variant={canvaStatus.connected ? 'primary' : 'secondary'} icon={canvaBusy ? LoaderCircle : ImagePlus} disabled={canvaBusy} onClick={() => makeLibraryImageEditable(selectedImage)}>{canvaBusy ? 'Opening Canva…' : 'Edit in Canva'}</Button>}<Button variant="secondary" icon={ArrowUpRight} onClick={() => { setPrompt(selectedImage.prompt?.split('\n\nVisual direction:')[0] || selectedImage.prompt || ''); setAspectRatio(selectedImage.aspect_ratio || '1:1'); setVisualStyle(selectedImage.visual_style || 'Modern'); setSelectedImage(null); setStudioTab('generate'); }}>Create variation</Button><Button variant="secondary" onClick={() => { const image = selectedImage; setSelectedImage(null); deleteLibraryImage(image); }}>Delete</Button><Button variant="secondary" onClick={() => { setSelectedImage(null); useImageInPost(selectedImage); }}>Use in post</Button></div></div></section></div>, document.body)}
      </div>
    </WorkspaceShell>
  );
}
