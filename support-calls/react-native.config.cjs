module.exports = {
  dependency: {
    platforms: {
      ios: { podspecPath: __dirname + "/StackshiftSupportCallsReactNative.podspec" },
      android: {
        sourceDir: "./android",
        packageImportPath: "import com.stackshift.support.calls.reactnative.StackshiftSupportCallsPackage;",
        packageInstance: "new StackshiftSupportCallsPackage()",
      },
    },
  },
};
