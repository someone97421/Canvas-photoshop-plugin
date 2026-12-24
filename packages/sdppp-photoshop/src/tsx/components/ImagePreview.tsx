import React, { useEffect, useState } from 'react';
import { Image, Spin } from 'antd';
import { sdpppSDK } from '@sdppp/common';
import { isVideo } from '../../utils/fileType';
import './ImagePreview.less';

interface ImagePreviewProps {
  images: Array<{
    url: string;
    source: string;
    thumbnail?: string;
    resource?: string;
    previewResource?: string;
    downloading?: boolean;
  }>;
  currentIndex: number;
  onIndexChange?: (index: number) => void;
}

function PreviewPicture({ image, index }: { image: ImagePreviewProps['images'][number]; index: number }) {
  const resource = image.previewResource;
  const [thumbnail, setThumbnail] = useState<string | null>();
  const [requestedOriginal, setRequestedOriginal] = useState(false);
  const [original, setOriginal] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!resource) return;
    let active = true;
    // 宿主解码失败会缓存通用 SVG 文件图标，不能把它当成 PNG 的缩略图。
    const showThumbnail = (src?: string) => {
      if (active) setThumbnail(src && !src.startsWith('data:image/svg+xml') ? src : null);
    };
    if (image.thumbnail) showThumbnail(image.thumbnail);
    else sdpppSDK.plugins.photoshop['fileResource.thumbnail']({ resource, maxSize: 512 })
      .then(result => showThumbnail(result.thumbnail), () => showThumbnail());
    return () => { active = false; };
  }, [resource, image.thumbnail]);

  // NAS 的原图 URL 需要会话头。只在放大或缩略图不可用时通过宿主读取本地原图。
  const needOriginal = requestedOriginal || thumbnail === null;
  useEffect(() => {
    if (!resource || !needOriginal) return;
    let active = true;
    sdpppSDK.plugins.photoshop.getImageBase64({ token: resource }).then(({ base64, error }) => {
      if (!active) return;
      if (base64) setOriginal(base64);
      else setError(error || '无法读取本地图片预览');
    }).catch((reason: Error) => {
      if (active) setError(reason.message || '无法读取本地图片预览');
    });
    return () => { active = false; };
  }, [resource, needOriginal]);

  const src = resource ? thumbnail || original : image.thumbnail;
  if (resource && !thumbnail && error) return <span role="alert">{error}</span>;
  if (!src) return <div className="image-preview__image">{resource && <Spin size="large" />}</div>;

  return (
    <Image
      src={src}
      alt={`Preview ${index + 1}`}
      className="image-preview__image"
      preview={resource ? {
        src: original || src,
        onVisibleChange: visible => { if (visible) setRequestedOriginal(true); },
        imageRender: node => error ? <span role="alert">{error}</span> : node,
      } : { src: image.url }}
      width="100%"
      height="100%"
      style={{ objectFit: 'contain', transition: 'opacity 0.2s ease' }}
      onError={() => {
        if (!resource) return;
        if (thumbnail) setThumbnail(null);
        else setError('无法解码本地图片预览');
      }}
    />
  );
}

export default function ImagePreview({ images, currentIndex }: ImagePreviewProps) {
  const currentImage = images[currentIndex];
  if (!currentImage) return null;

  return (
    <div style={{ position: 'relative', width: '100%', aspectRatio: '1', maxHeight: '100%' }}>
      {currentImage.downloading && (
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(128, 128, 128, 0.35)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10
        }}>
          <Spin size="large" />
        </div>
      )}

      {isVideo(currentImage.url) ? (
        <video
          src={currentImage.url}
          className="image-preview__image"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            transition: 'opacity 0.2s ease',
            cursor: 'pointer'
          }}
          onClick={(e) => {
            const video = e.target as HTMLVideoElement;
            if (video.paused) {
              video.play();
            } else {
              video.pause();
            }
          }}
        />
      ) : (
        <PreviewPicture key={currentImage.previewResource ?? currentImage.url} image={currentImage} index={currentIndex} />
      )}
    </div>
  );
}
