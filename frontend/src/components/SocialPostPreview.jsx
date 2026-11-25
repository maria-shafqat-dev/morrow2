import { useEffect, useRef, useState } from 'react';
import { MessageCircle, MoreHorizontal, Pencil, Send, ThumbsUp, UserRound } from 'lucide-react';
import { FaFacebookF, FaInstagram, FaLinkedinIn, FaTiktok } from 'react-icons/fa';
import './SocialPostPreview.css';

const NETWORKS = {
  facebook: { label: 'Facebook', Icon: FaFacebookF },
  instagram: { label: 'Instagram', Icon: FaInstagram },
  linkedin: { label: 'LinkedIn', Icon: FaLinkedinIn },
  tiktok: { label: 'TikTok', Icon: FaTiktok },
};

function getInitials(name) {
  return (name || 'Morrow').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}
export default function SocialPostPreview({
  name = 'Your account',
  avatar,
  platforms = [],
  caption = '',
  title = '',
  image,
  video,
  editable = false,
  onCaptionChange,
  captionPlaceholder = 'Double-click to add a caption…',
}) {
  const activePlatforms = platforms.length ? platforms : ['instagram'];
  const [platform, setPlatform] = useState(activePlatforms[0]);
  const platformKey = activePlatforms.join('|');
  const [editing, setEditing] = useState(false);
  const [draftCaption, setDraftCaption] = useState(caption);
  const editorRef = useRef(null);
  const network = NETWORKS[platform] || NETWORKS.instagram;
  const NetworkIcon = network.Icon;

  useEffect(() => {
    if (!activePlatforms.includes(platform)) setPlatform(activePlatforms[0]);
  }, [platform, platformKey]);

  useEffect(() => {
    if (!editing) setDraftCaption(caption);
  }, [caption, editing]);

  useEffect(() => {
    if (editing) editorRef.current?.focus();
  }, [editing]);

  const beginEdit = () => {
    if (!editable) return;
    setDraftCaption(caption);
    setEditing(true);
  };
  const commitEdit = () => {
    onCaptionChange?.(draftCaption);
    setEditing(false);
  };
  const cancelEdit = () => {
    setDraftCaption(caption);
    setEditing(false);
  };

  return (
    <article className={`social-post social-post--${platform}`}>
      <header className="social-post__header">
        <span className="social-post__avatar">{avatar ? <img src={avatar} alt="" /> : getInitials(name)}</span>
        <span className="social-post__identity"><strong>{name || 'Your account'}</strong><small><NetworkIcon aria-hidden="true" /> Preview · just now</small></span>
        <button type="button" className="social-post__more" aria-label="More post options (preview)"><MoreHorizontal size={19} /></button>
      </header>

      {activePlatforms.length > 1 && (
        <div className="social-post__platforms" aria-label="Preview platform">
          {activePlatforms.map((item) => {
            const option = NETWORKS[item] || NETWORKS.instagram;
            return <button type="button" key={item} className={item === platform ? 'is-active' : ''} onClick={() => setPlatform(item)} aria-pressed={item === platform}>{option.label}</button>;
          })}
        </div>
      )}

      {(caption || editable) && (
        <div className={`social-post__caption ${editing ? 'is-editing' : ''}`} onDoubleClick={beginEdit}>
          {title && <strong className="social-post__title">{title}</strong>}
          {editing ? (
            <textarea ref={editorRef} value={draftCaption} onChange={(event) => setDraftCaption(event.target.value)} placeholder={captionPlaceholder} aria-label="Edit post caption" />
          ) : (
            <p className={caption ? '' : 'is-placeholder'}>{caption || captionPlaceholder}</p>
          )}
          {editable && !editing && <button type="button" className="social-post__edit" onClick={beginEdit} title="Edit caption"><Pencil size={13} /> Edit caption</button>}
          {editing && <div className="social-post__edit-actions"><span>Caption</span><div><button type="button" onClick={cancelEdit}>Cancel</button><button type="button" className="is-save" onClick={commitEdit}>Done</button></div></div>}
        </div>
      )}

      {image ? <img className="social-post__media" src={image} alt="Post preview" /> : video ? <video className="social-post__media" src={video} controls /> : (
        <div className="social-post__media-placeholder"><UserRound size={26} /><span>Your post image appears here</span></div>
      )}

      <div className="social-post__engagement"><span><span className="social-post__like-dot">♥</span> Preview interactions</span><span>Comment · Share</span></div>
      <div className="social-post__actions" aria-label="Simulated social post actions">
        <button type="button" disabled><ThumbsUp size={17} /> Like</button>
        <button type="button" disabled><MessageCircle size={17} /> Comment</button>
        <button type="button" disabled><Send size={16} /> Share</button>
      </div>
      <p className="social-post__hint">Preview only · Double-click the caption to edit</p>
    </article>
  );
}

