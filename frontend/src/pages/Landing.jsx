import { useState } from 'react';
import { createPortal } from 'react-dom';
import CardSwap from '../components/CardSwap';
import cardSwapStyles from '../components/CardSwap.css?inline';
import FlexCarousel from '../components/FlexCarousel';
import flexCarouselStyles from '../components/FlexCarousel.css?inline';
import FolderFloat from '../components/FolderFloat';
import folderFloatStyles from '../components/FolderFloat.css?inline';

export default function Landing() {
  const [mounts, setMounts] = useState(null);
  const [selectedIdea, setSelectedIdea] = useState('');
  return (
    <>
      <iframe
        title="Morrow landing page"
        src="/morrow-landing.html"
        onLoad={(event) => {
          const doc = event.currentTarget.contentDocument;
          setMounts({
            hero: doc?.getElementById('hero-card-swap') ?? null,
            visuals: doc?.getElementById('visuals-flex-carousel') ?? null,
            folder: doc?.getElementById('content-folder-float') ?? null,
          });
        }}
        style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', border: 0, background: '#07090d' }}
      />
      {mounts?.hero && createPortal(
        <>
          <style>{cardSwapStyles}</style>
          <CardSwap width={400} height={290} cardDistance={38} verticalDistance={42} depth={85} skewAmount={4} />
        </>,
        mounts.hero,
      )}
      {mounts?.visuals && createPortal(
        <>
          <style>{flexCarouselStyles}</style>
          <FlexCarousel
            items={[
              { src: '/visuals-1.jpg', alt: 'Growth campaign poster with an autumn tree', title: 'Growth', subtitle: 'Brand campaign' },
              { src: '/visuals-2.jpg', alt: 'Floral typography campaign artwork', title: 'Good Things', subtitle: 'Lifestyle creative' },
              { src: '/visuals-3.jpg', alt: 'Fashion campaign at sunset', title: 'Chill Everyday', subtitle: 'Apparel campaign' },
              { src: '/visuals-4.jpg', alt: 'Colorful floral product campaign', title: 'Brighter Tomorrow', subtitle: 'Product campaign' },
              { src: '/visuals-5.jpg', alt: 'A hand offering an origami bird with flowers on a green background', title: 'Build a Future', subtitle: 'Purposeful design' },
              { src: '/visuals-6.jpg', alt: 'Editorial fashion campaign in a floral studio', title: 'Krea Explorations', subtitle: 'Editorial campaign' },
              { src: '/visuals-7.jpg', alt: 'Portrait surrounded by flowers and greenery', title: 'Who Cares?', subtitle: 'Fashion creative' },
              { src: '/visuals-8.jpg', alt: 'Fashion campaign framed by bold paper typography', title: 'Today, Let’s Go', subtitle: 'Campaign poster' },
            ]}
            preset="ribbon"
            intro="rise"
            fit="portrait"
            cardHeight={0.82}
            gap={18}
            radius={14}
            bend={0.08}
            dispersion={0.04}
            liquid={0}
            followCursor={false}
            squeeze={0.04}
            focusOnClick={false}
            autoplay
            interval={5}
            captions
            style={{ width: '100%', height: '510px' }}
          />
        </>,
        mounts.visuals,
      )}
      {mounts?.folder && createPortal(
        <>
          <style>{folderFloatStyles}</style>
          <FolderFloat
            items={[
              'Write a stronger opening hook',
              'Shorten this for Instagram',
              'Adapt it for LinkedIn',
              'Add a clear call to action',
              'Highlight the customer benefit',
              'Match the brand voice',
            ]}
            label="Caption ideas"
            sublabel={selectedIdea ? 'Idea selected' : 'Tap to explore'}
            trigger="click"
            closeOnSelect
            physics
            drift={0.12}
            folderColor="#321b4b"
            frontColor="#59328e"
            paperColor="#fbf9fd"
            itemColor="#ffffff"
            itemTextColor="#321b4b"
            labelColor="#ffffff"
            width={248}
            height={174}
            radius={16}
            spread={220}
            lift={22}
            tilt={4}
            flapAngle={28}
            restAngle={12}
            bounce={0.16}
            onSelect={(value) => setSelectedIdea(value)}
          />
          {selectedIdea && <p className="folder-float-selection">Selected idea · {selectedIdea}</p>}
        </>,
        mounts.folder,
      )}
    </>
  );
}
