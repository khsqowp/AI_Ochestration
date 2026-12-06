import { Editor } from '@tinymce/tinymce-react'

/* 고전적인 HTML WYSIWYG 에디터 (TinyMCE, 자가호스팅). 이미지는 선택 후 드래그 핸들로
   크기 조절, 더블클릭하면 속성 다이얼로그(크기 입력), 범위 선택 후 Ctrl+B/툴바로 볼드 등
   -- 전부 기본 플러그인만으로 동작. 저장 포맷은 마크다운이 아니라 HTML 문자열이다. */
export function NotebookEditor({ value, onChange, onUploadImage, readOnly }: {
  value: string
  onChange: (html: string) => void
  onUploadImage: (blob: Blob, filename: string) => Promise<string>
  readOnly: boolean
}) {
  return <Editor
    tinymceScriptSrc="/tinymce/tinymce.min.js"
    licenseKey="gpl"
    initialValue={value}
    disabled={readOnly}
    onEditorChange={content => onChange(content)}
    init={{
      height: 500,
      menubar: false,
      plugins: 'lists link image table code autolink',
      toolbar: 'undo redo | blocks | bold italic underline strikethrough | bullist numlist | link image table | code',
      content_style: 'body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; font-size: 14px; line-height: 1.7; }',
      automatic_uploads: true,
      file_picker_types: 'image',
      images_upload_handler: blobInfo => onUploadImage(blobInfo.blob(), blobInfo.filename()),
      paste_data_images: true,
      branding: false,
      promotion: false,
    }}
  />
}
