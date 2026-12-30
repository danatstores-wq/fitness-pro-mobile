import React, { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Language, rtl } from "../i18n";
type Props = { visible: boolean; language: Language; onFinish: () => void };
const steps = {
 en: [
  { icon: "footsteps", title: "Track your daily steps", body: "See your daily activity and build a consistent movement habit." },
  { icon: "barbell", title: "Explore your workouts", body: "Record your activity and review your exercise history." },
  { icon: "restaurant", title: "Use your Food Diary", body: "Log meals, review nutrition and scan product barcodes." },
  { icon: "stats-chart", title: "Follow your progress", body: "Review your fitness statistics and see how your habits change over time." },
  { icon: "person-circle", title: "Make Fitness Pro yours", body: "Add your profile details and goals to make your dashboard more useful." }
 ],
 fr: [
  { icon: "footsteps", title: "Suivez vos pas quotidiens", body: "Consultez votre activité quotidienne et adoptez une routine régulière." },
  { icon: "barbell", title: "Découvrez vos entraînements", body: "Enregistrez vos activités et consultez votre historique d’exercices." },
  { icon: "restaurant", title: "Utilisez votre journal alimentaire", body: "Enregistrez vos repas, consultez la nutrition et scannez les codes-barres." },
  { icon: "stats-chart", title: "Suivez vos progrès", body: "Consultez vos statistiques et observez l’évolution de vos habitudes." },
  { icon: "person-circle", title: "Personnalisez Fitness Pro", body: "Ajoutez votre profil et vos objectifs pour personnaliser votre tableau de bord." }
 ],
 ar: [
  { icon: "footsteps", title: "تابع خطواتك اليومية", body: "راقب نشاطك اليومي وابنِ عادة مستمرة للحركة." },
  { icon: "barbell", title: "اكتشف التمارين", body: "سجّل نشاطك وراجع سجل التمارين." },
  { icon: "restaurant", title: "استخدم سجل الطعام", body: "سجّل وجباتك وتابع التغذية وامسح الرموز الشريطية للمنتجات." },
  { icon: "stats-chart", title: "تابع تقدمك", body: "راجع إحصاءات لياقتك وتطور عاداتك مع الوقت." },
  { icon: "person-circle", title: "خصص Fitness Pro", body: "أضف بيانات ملفك الشخصي وأهدافك للاستفادة من لوحة التحكم." }
 ]
} as const;
export default function FirstRunTutorial({ visible, language, onFinish }: Props) {
 const [step, setStep] = useState(0);
 const rtlLayout = rtl(language);
 const copy = steps[language][step];
 const total = steps[language].length;
 const finish = () => { setStep(0); onFinish(); };
 return (
  <Modal visible={visible} transparent animationType="fade" onRequestClose={finish} statusBarTranslucent>
   <View style={styles.scrim}>
    <View style={styles.card}>
     <View style={[styles.topRow, rtlLayout && styles.reverse]}>
      <Text style={styles.eyebrow}>{language==="ar"?"دليلك السريع":language==="fr"?"GUIDE DE DÉMARRAGE":"QUICK START GUIDE"}</Text>
      <Pressable onPress={finish} accessibilityRole="button"><Text style={styles.skip}>{language==="ar"?"تخطي":language==="fr"?"Passer":"Skip"}</Text></Pressable>
     </View>
     <View style={styles.iconCircle}><Ionicons name={copy.icon as any} size={48} color="#17324D" /></View>
     <Text style={[styles.title,rtlLayout&&styles.rtlText]}>{copy.title}</Text>
     <Text style={[styles.body,rtlLayout&&styles.rtlText]}>{copy.body}</Text>
     <View style={styles.progressRow}>{steps[language].map((_,i)=><View key={i} style={[styles.dot,i===step&&styles.activeDot]}/>)}</View>
     <View style={[styles.controls,rtlLayout&&styles.reverse]}>
      <Pressable onPress={()=>setStep(v=>Math.max(0,v-1))} disabled={step===0} style={[styles.secondary,step===0&&styles.disabled]}><Text style={styles.secondaryText}>{language==="ar"?"السابق":language==="fr"?"Précédent":"Previous"}</Text></Pressable>
      <Pressable onPress={()=>step===total-1?finish():setStep(v=>Math.min(total-1,v+1))} style={styles.primary}>
       <Text style={styles.primaryText}>{step===total-1?(language==="ar"?"ابدأ الآن":language==="fr"?"Commencer":"Get started"):(language==="ar"?"التالي":language==="fr"?"Suivant":"Next")}</Text>
       <Ionicons name={rtlLayout?"arrow-back":"arrow-forward"} size={17} color="#092B50"/>
      </Pressable>
     </View>
     <Text style={styles.counter}>{step+1} / {total}</Text>
    </View>
   </View>
  </Modal>
 );
}
const styles=StyleSheet.create({
 scrim:{flex:1,backgroundColor:"rgba(3,16,31,0.82)",justifyContent:"center",alignItems:"center",padding:22},
 card:{width:"100%",maxWidth:440,backgroundColor:"#FFFFFF",borderRadius:26,padding:24,alignItems:"center",shadowColor:"#000",shadowOpacity:0.25,shadowRadius:24,elevation:12},
 topRow:{width:"100%",flexDirection:"row",justifyContent:"space-between",alignItems:"center"},reverse:{flexDirection:"row-reverse"},
 eyebrow:{color:"#1686E8",fontSize:10,fontWeight:"900",letterSpacing:1.3},skip:{color:"#53677D",fontSize:13,fontWeight:"800",padding:6},
 iconCircle:{width:104,height:104,borderRadius:52,backgroundColor:"#EAF4FF",justifyContent:"center",alignItems:"center",marginTop:28,marginBottom:22},
 title:{color:"#17324D",fontSize:23,lineHeight:30,fontWeight:"900",textAlign:"center"},body:{color:"#53677D",fontSize:15,lineHeight:23,textAlign:"center",marginTop:12,minHeight:70},
 rtlText:{textAlign:"right",writingDirection:"rtl"},progressRow:{flexDirection:"row",gap:7,marginTop:24,marginBottom:24},
 dot:{width:7,height:7,borderRadius:4,backgroundColor:"#D8E3EF"},activeDot:{width:22,backgroundColor:"#1686E8"},
 controls:{width:"100%",flexDirection:"row",gap:10},secondary:{flex:1,borderRadius:13,borderWidth:1,borderColor:"#D7E2ED",paddingVertical:14,alignItems:"center"},
 disabled:{opacity:0.35},secondaryText:{color:"#53677D",fontWeight:"800"},primary:{flex:1.5,borderRadius:13,backgroundColor:"#FFC928",paddingVertical:14,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8},
 primaryText:{color:"#092B50",fontWeight:"900"},counter:{color:"#8A9AAF",fontSize:11,fontWeight:"700",marginTop:16}
});
