// What `react-native` resolves to in the vitest run (see `main.ts`): the
// primitives wrapped by react-native-css, which turn `className` into a style
// react-native-web renders as a class. Mirrors the components metro swaps in
// on web (`react-native-css/metro`, `webResolver`), VirtualizedList excluded.
export * from "react-native";
export { ActivityIndicator } from "react-native-css/components/ActivityIndicator";
export { Button } from "react-native-css/components/Button";
export { FlatList } from "react-native-css/components/FlatList";
export { Image } from "react-native-css/components/Image";
export { ImageBackground } from "react-native-css/components/ImageBackground";
export { KeyboardAvoidingView } from "react-native-css/components/KeyboardAvoidingView";
export { Pressable } from "react-native-css/components/Pressable";
export { ScrollView } from "react-native-css/components/ScrollView";
export { Switch } from "react-native-css/components/Switch";
export { Text } from "react-native-css/components/Text";
export { TextInput } from "react-native-css/components/TextInput";
export { TouchableHighlight } from "react-native-css/components/TouchableHighlight";
export { TouchableOpacity } from "react-native-css/components/TouchableOpacity";
export { TouchableWithoutFeedback } from "react-native-css/components/TouchableWithoutFeedback";
export { View } from "react-native-css/components/View";
