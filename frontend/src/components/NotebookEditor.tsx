import { useEffect, useRef } from 'react'
import { Crepe } from '@milkdown/crepe'
import '@milkdown/crepe/theme/classic.css'

/* WYSIWYG 마크다운 에디터 (Milkdown Crepe). 보이는 그대로 입력하면서 내부적으로
   마크다운 문자열을 유지 -- 분리된 "편집/미리보기" 패널과 그 사이 이중 스크롤을 없앤다.
   Crepe는 생성 뒤 문서 내용을 통째로 바꾸는 API가 없어서, 기록을 바꿀 때는 부모가
   key(entry id)를 바꿔 이 컴포넌트를 통째로 다시 마운트한다. */
export function NotebookEditor({ value, onChange, onUploadImage, readOnly }: {
  value: string
  onChange: (markdown: string) => void
  onUploadImage: (file: File) => Promise<string>
  readOnly: boolean
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const crepeRef = useRef<Crepe | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onUploadRef = useRef(onUploadImage)
  onUploadRef.current = onUploadImage

  useEffect(() => {
    if (!hostRef.current) return
    let disposed = false
    const crepe = new Crepe({
      root: hostRef.current,
      defaultValue: value,
      featureConfigs: {
        [Crepe.Feature.ImageBlock]: { onUpload: file => onUploadRef.current(file) },
      },
    })
    crepeRef.current = crepe
    crepe.setReadonly(readOnly)
    crepe.on(api => api.markdownUpdated((_ctx, markdown, prevMarkdown) => { if (!disposed && markdown !== prevMarkdown) onChangeRef.current(markdown) }))
    void crepe.create()
    return () => { disposed = true; crepeRef.current = null; void crepe.destroy() }
    // 마운트당 1회만 생성 -- 기록 전환 시 부모가 key를 바꿔 이 컴포넌트째로 재마운트한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { crepeRef.current?.setReadonly(readOnly) }, [readOnly])

  return <div className="notebook-wysiwyg" ref={hostRef}/>
}
