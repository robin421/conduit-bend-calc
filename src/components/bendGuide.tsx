import { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { DiagramInput } from '../calculators/diagrams/diagrams';
import { useI18n } from '../i18n';
import { normalizeToolName } from '../lib/analytics';
import { trackGrowthEvent } from '../lib/growth';
import { useReviewModalGuard } from '../lib/inAppReview';
import { useTheme } from '../theme';
import BendDiagram from './bendDiagram';
import { CloseIcon, ExpandIcon } from './toolIcons';

/**
 * v2.0 常驻双视图工程图解卡片：
 * - 首屏永远展开（不再折叠藏在按钮后面），让电工边调数边实时看施工图与 0" 直管打点条；
 * - 右上角轻量放大图标，点击可全屏预览大图 + 完整弯管口诀摘要。
 */
export default function BendGuide({
  input,
  summary,
  height = 205,
  toolName,
}: {
  input: DiagramInput;
  summary?: string;
  /** 向后兼容保留 prop，v2.0 默认永远展开 */
  defaultExpanded?: boolean;
  height?: number;
  toolName?: string;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const [modalOpen, setModalOpen] = useState(false);
  useReviewModalGuard(modalOpen);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.diagramCanvas,
          borderColor: theme.colors.border,
          borderRadius: theme.radius + 2,
        },
      ]}
    >
      <BendDiagram input={input} height={height} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('workbench.expandDiagram')}
        onPress={() => {
          const slug = toolName ?? input.kind;
          trackGrowthEvent('diagram_expanded', {
            bend_type: input.kind,
            tool_name: normalizeToolName(slug),
          });
          setModalOpen(true);
        }}
        hitSlop={8}
        style={({ pressed }) => [
          styles.expandBtn,
          {
            backgroundColor: theme.colors.diagramBadgeBg,
            borderColor: theme.colors.diagramBadgeBorder,
            opacity: pressed ? 0.75 : 0.92,
          },
        ]}
      >
        <ExpandIcon size={14} color={theme.colors.textSecondary} />
      </Pressable>

      <Modal
        visible={modalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModalOpen(false)}
        statusBarTranslucent
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFillObject}
            onPress={() => setModalOpen(false)}
          />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.colors.textPrimary }]}>
                {t('workbench.stepNotes')}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('workbench.closeDiagram')}
                onPress={() => setModalOpen(false)}
                hitSlop={8}
                style={styles.closeBtn}
              >
                <CloseIcon size={18} color={theme.colors.textSecondary} />
              </Pressable>
            </View>
            <View
              style={{
                borderWidth: 1,
                borderColor: theme.colors.border,
                borderRadius: theme.radius,
                overflow: 'hidden',
              }}
            >
              <BendDiagram input={input} height={290} />
            </View>
            {summary ? (
              <Text
                style={{
                  color: theme.colors.textPrimary,
                  fontSize: 14,
                  lineHeight: 21,
                  marginTop: 12,
                }}
              >
                {summary}
              </Text>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  expandBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(8, 15, 26, 0.72)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    ...(Platform.OS === 'web' ? { maxHeight: '90%' as unknown as number } : null),
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  closeBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
